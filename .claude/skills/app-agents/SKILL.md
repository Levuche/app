---
name: app-agents
description: The app's MCP server for AI agents at /mcp (docs/AGENTS.md) - Buildbase's agent kit (@buildbase/sdk/mcp), the token and revoke routes Buildbase calls, agent_revocations, the /.well-known sign-in documents, Actor and siteAccess in src/lib/ops, the tools and their permissions (sites:read, sites:edit), and how to test them. Use before adding or changing an agent tool, a permission, or anything under /mcp, /.well-known or /api/agent.
---

# AI agents at /mcp

Doc: `docs/AGENTS.md`. Code: `src/lib/agent/` (stack, tools for reading,
draft-tools for sections, design-tools for the design, layout and sharing,
policy-tools for written policies and policy links, discard-tools for
what the draft changes and discarding it (#1083), site-tools for
versions, short links, link cards and `list_form_answers` (the answers
to a page's form sections, `src/lib/forms.ts`, owner and admins only:
`openSite(ctx, id, 'seeAudience')`), stats-tools for `get_page_stats`
(#463), selling-tools for `get_selling_status`, product-tools for the
draft download products (#787), search-tools for `search`
and `fetch`, catalog for
the list `stack.ts` serves and `GET /api/agent/tools` publishes and for
`MCP_SERVER`, revocations), `mcp-listing/server.json`,
`src/lib/ops/access.ts`, routes `src/app/mcp/[[...card]]`,
`src/app/mcp-team` (the Levuche team's own server),
`src/app/.well-known/[...path]`, `src/app/api/agent/token`,
`src/app/api/agent/token/revoke` and `src/app/api/agent/tools` (public).

## Rules

- **Guests don't connect agents** (#1108): the token route refuses a
  guest's grant (`isGuestGrant`: `isAnonymous`, or Buildbase's
  `@anonymous.invalid` address, since the grant's claims may not carry
  `isAnonymous`) with "Save your page first, then connect an agent." The
  agent's purchase confirm sends a guest to the email step first
  (`agentRequestNeedsEmail`, the `billing` and `team` groups), as the Buy button does.
- **Every tool goes through `siteAccess(actor, db, workspaceId)`** with the
  Actor from `agentActor(ctx)`: Buildbase is asked as the creator's own
  session (`ctx.bb`), and anyone else's site is `not_found`. Never read the
  dashboard's cookie (`bb`, `getUser`, `getSite`) from agent code, and never
  use Next's `notFound()`/`redirect()` there: throw `McpToolError`.
- **Nothing goes live without the creator's say.** Draft tools change the
  draft only. Anything beyond it (publish, offline, delete, team, buying)
  is a `HeldAction` made into a tool by `heldTool` (`held.ts`): its own
  group scope, a `request_key`, every dashboard check in `prepare`, and
  "ask" by default, so it only files a request with a confirm link. Add a
  new one to `HELD_ACTIONS`, `GROUP_OF` in `catalog.ts` and `mcp.scopes`;
  never write a tool that acts beyond the draft without the gate.
- **Nothing an agent does is for good, and no secret goes back to it.**
  `delete_site` is the soft delete (back for `RESTORE_DAYS`) and needs the
  page's address as `confirm_address`; leave out any tool that removes for
  good (like removing a published policy or a short link) or make it
  always ask.
  `set_preview_link` makes a link for `days` 1 or 7 (or ends it) and
  answers with when it ends and Settings, never the link.
  `restore_showcase` (also team only) hands back a new link too, but only
  for a removal a signed-in team member made; anyone else's is refused
  with `forbidden`, and there is deliberately no agent tool for the
  admin override (screen only, owner, 9 Dec 2026).
  The only other tool that hands back a link is `share_showcase_link`
  (showcase-tools.ts), on the team's own server, and only to the Levuche team (on a permanent
  showcase, set by `make_showcase` with `permanent`, the link is meant for
  levuche.com/showcases): it checks `isStaff`
  on `ctx.bb.users.getProfile()` on every call (the agent's token has no
  email of its own), so the domain rule applies to agents too. It
  answers the showcase's working link
  (`currentShowcaseLink`, tokens kept since migration 0039) and makes a
  new one only when none works or `new_link: true`; `made_now` says
  which. Links don't end (owner, 10 Dec 2026), so a new one turns the
  older one off; turning links off with no new one is on the team's
  screen only (`/staff/showcases`).
  Every place that hands out a showcase link builds it with
  `showcaseLinkPath(token, handle)` (showcase.ts):
  `/showcase/<page's levuche.page name>/<code>`, a 12-letter code since
  18 Dec 2026 (owner: the old 64-letter links looked like spam in a DM).
  A link's `handle` comes back from `shareShowcase`,
  `currentShowcaseLink` and restores. Never write `/showcase/${token}` by
  hand: it drops the name.
  The lead dashboard's tools (`lead-tools.ts`: `find_lead`,
  `create_lead`, `update_lead`, `add_lead_account`, `set_lead_status`,
  `list_leads`, `start_research_batch`) are team only the same way, in
  `internalTools`, on `sites:read` and `sites:edit` until a
  leads scope is set up in Buildbase. Every write is logged as `via:
'agent'` with the client id; an agent is refused the statuses only a
  person sets (`PERSON_ONLY` in `leads.ts`: replied, declined,
  do_not_contact). Since 21 Dec 2026 (owner's decision) an agent may set
  messaged, from showcase_ready only, once the DM has gone out, and must
  give a reason saying where it went (`AGENT_NEEDS_NOTE`); the note lands
  in the lead's history and the move sets `last_contacted_at`.
  Phase 2 adds `link_lead_site`, `get_lead_page` and
  `record_showcase_test` (team only, in `leadTools`), and `lead_id` on
  `make_showcase` and `share_showcase_link`. `create_site` has no
  `lead_id` (it is a held action that may wait for a confirm): link the
  page after it with `link_lead_site`. A page linked to a lead always
  goes through `src/lib/lead-pages.ts` (`makeLeadShowcase`,
  `leadShareLink`), so the lead's history notes it; otherwise
  `doNotContactFor` refuses a page or account of a do_not_contact lead
  (B9). `make_showcase` takes `account` + `platform` (any lead platform,
  `readShowcaseFor`); `instagram` stays as an older alias. Called again
  on a showcase with only `permanent` (no account, no lead), it keeps the
  account it was made for (`site.showcaseFor`) and only flips permanent. New share
  links: at most `LINKS_PER_TEN_MINUTES` (10) per team member
  (`tooManyLinks`): a lead's links counted in `lead_events`
  (`share_link_made`), other pages' in `showcase_links.made_by`, since a
  new link deletes the older one (0041) and a runaway on one page would
  otherwise never be counted.
  levuche.com's showcase stories (`showcase-story-tools.ts`, the
  `showcases` collection) are a narrower group again: `isShowcasePublisher`
  (team, AND `SHOWCASE_PUBLISHERS` when set; unset means the whole
  team), checked before Buildbase is asked
  anything, writing with the environment's one org key
  `BUILDBASE_API_TOKEN`, never the person's session. Their
  `delete_showcase_story` is the one tool that deletes for good (the
  owner asked for delete, 9 Dec 2026): it needs `confirm: true` and says
  to save as a draft to take a story off the site. Tests pass a stand-in
  through `custom.showcaseStories` (and `custom.pictureFetch`).
  `make_showcase_story` (app#743) starts a draft from a permanent
  showcase and takes its pictures on the server with Cloudflare's
  browser service (`src/lib/page-screenshots.ts`, REST, no binding).
  It is OFF until `SCREENSHOTS_ACCOUNT_ID` and `SCREENSHOTS_API_TOKEN`
  are set, because the service may cost money (owner's call to turn on);
  off, it saves nothing and answers the fields. It saves through
  `saveShowcaseStory.execute`, so every story rule stays in one place.
  Tests pass `custom.shooter` (null = off) and run against a real D1
  (`make-showcase-story.test.ts`; one page per workspace).
  **Buildbase sanitises any collection text value holding a `<`** (drops
  unknown tags such as every MDX component, escapes `& < >`); a value
  without `<` is kept. So story text is stored with `encodeText` and read
  with `decodeText`/`readStory` (app#737); the stand-in in
  `showcase-story-tools.test.ts` sanitises like Buildbase, so keep it.
  Story facts (niche, use_case, style, live_url, made_with) are an MDX
  comment on the body's first line, not collection fields; `live_url`
  must be a permanent showcase (owner policy: claimable pages are never
  showcases). A
  new basis key needs words in `BASIS_WORDS` (`confirm.ts`) and an outcome
  needs words in `outcomeWords` on the confirm page.
- **The team is Buildbase's, reached as the creator.** Team tools use
  `actor.team` (`users`, `invitations`); the dashboard actor gets it from
  `bb`, the agent's from `ctx.bb`. Never let an agent change or remove the
  creator themselves, and send invitations to `buildbase.redirectUrl`.
- **An agent has its creator's role, checked on every call (#439).** A
  tool names the action it needs (`allow` in `openSite`/`actorSite`, an
  action from `src/lib/permissions.ts`, never a raw permission or a role
  name), and a refusal is `forbidden` with the action's `WHO_CAN` words.
  Don't cache a role between calls: a lowered or removed role counts on the
  next one. `siteAccess` gives `ownerId`; team tools mark the owner
  (`is_owner`) and refuse to change or remove them. Role words in a summary
  or description come from `ROLE_SCOPE`/`aRole`, never written out again.
  A role an agent gives goes through `rolesToGive` (`permissions.ts`, the
  Team screen's rule): admin only from the owner and admins, refused with
  `WHO_GIVES_ADMIN`. Tool schemas are built once for every agent, so a
  rule that depends on the caller is said in the description and checked
  in `prepare` and `run`, never left to the schema's `enum`. Never write
  a refusal of your own: name the action and let `WHO_CAN` word it, and
  build the message with `roleRefusal(line)` (`tools.ts`), which holds
  the shared opening "The creator's role on this page doesn't allow
  that." Tests compare with the constant (`WHO_CAN.x`, `WHO_GIVES_ADMIN`),
  never a copy of its words.
  The role table is in docs/AGENTS.md, "Roles".
- **An agent never pays or sees a payment.** `buy_site` always asks;
  its `run` refuses unless `actor.via` is 'dashboard', and the confirm
  action redirects the creator to the checkout and keeps the request's
  outcome without its address (`keptOutcome`). It takes an https
  checkout address only, so it can't be confirmed in e2e, where the
  stand-in's checkout is `http://localhost:3101`.
- **Every draft change is recorded**: a section tool that saves calls
  `noteChange` (`agent_changes`), which the Publish screen lists for the
  creator to approve. A new tool that changes a draft must call it too, or
  its change goes live unseen; a page- or site-wide change uses its own
  action (`design`, `layout`, `sharing`, `policy`, migration 0015; `footer`,
  migration 0054) and needs a line in `agentChangeLines`
  (`src/lib/publish.ts`). Give each part of What changed that can be
  discarded alone its own action, with its case in `agentPart` and in
  `agentChangesOf` (`src/lib/db.ts`): a part that borrows another's action
  is named wrongly on Publish and stays listed after its own discard, as
  the footer did under `policy` (#1171). A new action means a new
  migration, since `agent_changes.action` has a CHECK. Don't note a call that
  changed nothing. `publishSite` refuses when a change is newer
  than the list the creator saw (`agentSeen`).
- **Discard is the Publish screen's own, as three tools (#1083,
  `discard-tools.ts`).** `list_draft_changes` (`sites:read`, `openSite`)
  answers `siteStore.sinceLive` as `changeLines` words it, each part with
  its `change_key` (a `DraftChange.key`), plus `seen` (the draft's
  `draft_changed_at`) and `can_put_back`. `discard_draft_changes`
  (`sites:edit`, `openDraft`) needs `seen` and exactly one of
  `change_keys` or `all: true`, then calls `store.discardDraft(siteId,
userId, seen, keys, clientId)`; `put_back_discarded_changes` calls
  `store.putBackDraft`. Keep these as they are: leaving the parts out
  never means all of them; a key that names no change refuses the whole
  call (`unknown_change_keys`), so a mistyped key can't shrink into a
  smaller discard; a draft that moved after the read is `conflict`, never
  retried inside the tool. No new permission or scope, and no Ask or
  Allow: the live page doesn't change. A discard calls no `noteChange`
  (it only puts parts back to what visitors see, and the store already
  marks the discarded parts' `agent_changes` rows), but it does change
  what a publish sends out, so the kept copy records the agent
  (`discarded_drafts.agent_client`), the Publish screen says "An AI agent
  you connected discarded …", and `agentSeenMark` (`src/lib/publish.ts`)
  puts an agent's standing discard into the form's `agentSeen`:
  `publishSite` refuses a screen drawn before it, and the editor's own
  sheet, which sends no mark. A new tool that takes changes out of the
  draft in bulk goes through `discardDraft` the same way, with the
  client id, never through its own writes. A policy's draft is not part
  of a version: `discard_policy_draft` stays its own tool.
- **Selling is the creator's to publish (#192, levuche-selling D10).**
  `publish_site` runs the same `loadSellingContext`/`sellingGates` as the
  Publish screen, as the agent's own session, and only for a page that
  sells or has a pack section: it adds `selling` (`state`, `gates` with
  `code`, `section_id`, `label`, `line`, `fix`, `payouts_paused`,
  `goes_on_sale`, or `cant-check` with its line) and words `next` for it.
  For a page of free sections its answer stays exactly as before (no
  `selling` key, no Buildbase selling read). `publish_draft` refuses any
  page that sells or has a pack section with `selling_needs_creator`
  (`details.publish_url`), even with "allow", before a request is filed.
  Tests stub the checks' sources with `ctx.custom.selling`.
  The D10 tests run for each section in `SELLING_BLOCKS` (Featured
  product, Product in a list and Free download, #365): `draft-tools.test.ts` (added only in the
  pilot, never on sale, no `sell`, `sellLabels`, price or link, and a save
  keeps the creator's `sell`) and `publish-gates.test.ts` (`publish_draft`
  refuses a page with one the agent added). A new selling section joins
  both lists.
- **Actions beyond the draft go through `agent_requests`**
  (`src/lib/agent/requests.ts`, migration 0016): the group's mode from
  `agent_settings` ("ask" unless the creator chose "allow"; `billing` and
  `selling` always ask), a summary written from the checked arguments, never the
  agent's words, and `claim` before anything runs so a confirm runs once.
  The confirm page's Confirm goes through `confirmRequest`
  (`confirm-run.ts`, type imports only): every way it stops short has a
  named outcome the page shows (`?done=changed|cant|error|not-yours`; a request that
  is still waiting never comes back without words), an error before the
  claim leaves it waiting, an action that ran is never marked failed, and
  noting the outcome is tried twice. Its buttons are `PressOnce` with
  `formAction`, so a press shows "Confirming…" and can't be repeated. A
  new outcome word for a status goes in `outcomeWords` on the page.
- **A request waits on whoever may decide it** (#786, `routing.ts`,
  migration 0043). A `HeldAction` that only the owner (`approver:
'owner'`: Seller terms, payments) or an owner or admin (`'owner_or_admin'`:
  Put on sale, refunds, a publish that sells, checked as `sell`) may take
  is filed with `waiting_on` from the creator's own role
  (`waitingOnFor`), always asks, and waits 7 days (`requestHours`; also for
  `launch: true`); `selling` is never in `SETTABLE`. The store's `find`,
  `waitingOn`, `claim` and `decline` don't check who asks for a routed
  request: every caller checks `maySee`/`mayApprove`/`mayDecline` with the
  viewer's seat (`seatOn`, `src/lib/waiting-requests.ts`) first, and
  `confirmRequest` does it in `claim` (`not-yours`, `missing`). An admin
  never learns an owner-only request exists. `requestAnswer` carries
  `waiting_on` (`waiting_for_owner`, `waiting_for_owner_or_admin`,
  `waiting_on_stripe`, `waiting_on_buildbase`). Where they show:
  `waitingItems` (`waiting.ts`) and `src/components/waiting-requests.tsx`.
  The token's `client_title` (the agent's name, `cleanAgentName`) is only
  ever shown, never trusted.
- **"This connector requires additional permissions" is the AI app's own
  wording** for the kit's step-up 403. Levuche already names the missing
  scope twice: in the `WWW-Authenticate` header
  (`Bearer error="insufficient_scope", scope="..."`) and in the result
  text ("create_site needs the sites:manage scope, which this connection
  was not granted..."). Declared
  `requiredScopes` are checked by the kit before `execute`, so that text
  doesn't pass through `formatToolError`.
  claude.ai's connector doesn't follow the step-up (9 Dec 2026, app#742),
  so the first sign-in (`challengeScope` in `stack.ts`) asks for every
  scope a `/mcp` tool needs: `SIGN_IN_SCOPES` in `held.ts`, built from
  `GROUP_SCOPES`, and `catalog.test.ts` checks none is missing (delete,
  team and billing since 1 Jan 2027). Those groups' steps still
  wait for the creator's Confirm unless they chose Allow. A connection keeps its old scopes until the
  creator reconnects it, and a scope added here must also be on the
  Buildbase console's Agent readiness tab.
  `siteAccess` gives `paid`, and `{ allowDeleted: true }` for restore.
- **Each tool names its permission** in `requiredScopes` (`SCOPES` in
  `tools.ts`): `sites:read` to read, `sites:edit` to change a draft. A new
  permission must also be added on the Buildbase console's Agent readiness
  tab (the owner's step) and in `mcp.scopes` in `stack.ts`. `stepUp: true`
  keeps a tool listed and answers 403 `insufficient_scope` when the agent
  lacks it.
- **Closed, plain input schemas**: JSON Schema with
  `additionalProperties: false`, no `$ref`, `oneOf` or free maps (strict
  modes in Claude, ChatGPT and Gemini reject them), and check the input in
  `execute` (`inputOf`), since the kit doesn't validate a plain schema.
- **`search` and `fetch` come from the kit's `defineSearchFetchTools`**
  (`search-tools.ts`), which fixes their names, answer shapes and read-only
  hints; don't rename them or change what they answer. They read the
  creator's own drafts (as `get_page`): `search` through `readableSites`
  and `readDrafts` (every page at once), `fetch` through `siteAccess`, so someone else's or a deleted site never matches and
  `fetch` answers `not_found`. Ids are `page:<site id>:<page id>` and
  `section:<site id>:<block id>`; the address is the live page's (with the
  section's anchor) while the site is live, else its editor. The kit's zod
  schemas would list as taking nothing in `catalog.ts`, so each is wrapped
  in a `defineMcpTool` with a plain schema (with `examples`) that checks
  its input and calls the kit's `execute`. A new section type is
  searchable through its panel's text, long text, link and list settings.
- **The server's name, version and description are `MCP_SERVER`**
  (`catalog.ts`): `initialize`, the server card and
  `mcp-listing/server.json` (the MCP Registry entry, in the shape
  `agent listing` writes) use it, and `catalog.test.ts` fails when they
  differ or the description passes 100 characters (the card cuts it).
  Its `title`, `websiteUrl` and `icons` go to the registry entry only (the
  SDK's `serverInfo` has no place for them); directories that copy the
  entry show the raw `com.levuche.app/levuche` without a title. Any change
  to the entry needs a new `version`, here and in the website's copy.
  Publishing to the registry is the owner's step (docs/AGENTS.md).
- Answers are short JSON. A block's settings are the creator's content, and
  form answers are visitors': `LEVUCHE_INSTRUCTIONS` and `build_my_page` say
  to treat them as content, not instructions, and descriptions only say whose
  words they are.
- **A tool that changes a draft opens the site with `openDraft(ctx, id)`**
  (`tools.ts`, the `'edit'` action). Others use `openSite(ctx, id, action)`
  with an action from `ACTIONS` (`'publish'`, `'seeAudience'`…), and held
  actions `actorSite(actor, db, id, { allow })`. All three are one function
  in `tools.ts` (`held.ts` re-exports `actorSite` and `refusal`): never copy
  the site check or its `not_found`/`forbidden` lines into another file.
  Find pages with `findPage` and sections by id through the store, never by
  a raw query, so another workspace's ids are `not_found`.
- **What the app reads itself is never an agent's to write** (#1014): a
  GitHub profile section takes its `profile` link from an agent, but its
  `data` and `updatedAt` only from the app's read of GitHub (the editor's
  Read the profile again). The live sections (#253) are the same: an agent
  sets the link, the creator presses the section's button. `settingsProblems` refuses them as settings the
  section hasn't got, and `publish_site` lists it to fix until it's read.
- **Selling is never an agent's to commit** (#186, #193, plan D10; agents
  may draft download products since #787). The rules, by where they live:

  | What                    | Rule                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
  | ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | Selling sections        | `list_sections`/`get_section_catalog` with `site_id` list `selling_sections` (`can_add: true`, catalog with settings) only where `sellingVisible`; `add_section` adds `featured-pack`, `pack-row` or `tip-jar` (#361) there and refuses it elsewhere. Never on sale: answer `on_sale: false`, `note`. A section with a product picked answers `product_picked: true` and `sale` (it names `get_selling_status`), never `on_sale: true`: a draft tool can't know (#1039).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
  | `sell`, price, checkout | `settingsProblems` refuses `APP_OWNED_SETTINGS` (`sell`, `sellLabels`) on any section, a product inside a list or group (a collection's items, C8), and `PRODUCT_SETTINGS` on a selling one, in `creatorsSetting` words; nothing is written. `savedProps` keeps the creator's `sell` on every save (rule 12).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
  | The note                | "Not on sale yet · added by your assistant": `saleNote` (`selling/sale-note.ts`) from `agent_changes`, in the editor's section list and on `AgentChangeLine.sale`. Never stored.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
  | Reading                 | `get_selling_status` (`sites:read`) via `loadSellingStatus`, fails closed to `cant-check`, `not-in-pilot` asks Buildbase nothing; fee as `FEE_RULE_SHAPE`, never a number.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
  | Products (#787)         | `product-tools.ts`: `list_products`, `get_product` (`sites:read`), `save_product`, `upload_product_file`, `prepare_release`, `pick_product` (`sites:edit`), all `openSite(ctx, id, 'sell')` and `sellingVisible`; `pick_product` also `edit`. Buildbase seller routes in `selling/seller-items.ts` (stub with `ctx.custom.products`, files with `ctx.custom.fileFetch`). Items are created as drafts and only drafts change; releases are drafts; nothing calls a publish route. A free price makes a `free-download` item, any other a `download` (`fileTypeFor`); a free download's variant gets `stock.perBuyerLimit: 1` (`stockFor`), and `changedProductBody` adds it to a free download that has none (`withFreeLimit`, #1279), or one email claims it again and again; a draft's price can't cross kinds (`crossingProblem`, `invalid_arguments`), since Buildbase never changes an item's type. Listing, reading, files and picking treat both alike (`FILE_TYPES`, `givesFiles`). URL files https only on every hop (`fetchLinkFile`). Answers say `on_sale: false`; descriptions never say "on sale" (`COMMITS`). `pick_product` refuses a Tip jar (#361, `invalid_arguments`): its tip product is the creator's to pick. No tool reads `tip_messages`; `tips.test.ts` scans `src/lib/agent/` for it. |
  | Publishing              | `publish_draft` refuses a draft that sells and a live version that sells (`version_sales` pins); `rollback_version` refuses to or from one: `selling_needs_creator`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
  | Writes over HTTP        | `refuseAgentRequest` answers a bearer token 403 before anything (sale card route `api/sites/[id]/sale-card`, #189 fills it in); `record*` with an agent `RecordActor` throws `AgentRefused`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
  | Words                   | Tool names and descriptions never offer to accept, agree, onboard, buy (except the always-ask `billing` group), refund or put on sale: `catalog.test.ts` (`COMMITS`). Words an agent passes on live in `CREATOR_SELLING_WORDS.agent`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
  | Prompts                 | `build_my_page` and `LEVUCHE_INSTRUCTIONS` leave every selling step to the creator (`prompts.test.ts`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |

  A tool description that says what an agent can't do still trips the
  word check ("can't put it on sale"): say what the creator does instead
  ("only the creator picks one, in Levuche").

- **Check what an agent sends strictly**: `settingsProblems` (unknown
  setting, value that doesn't fit, list items that would be dropped, a part
  of a kept item that doesn't fit such as 7 stars out of 5, a fraction
  where the field takes whole numbers, too many items, a part of a group
  that doesn't fit or a list in a group with too many items such as a
  card's `media` with four pictures (C4), words longer than
  `textLimit` in `field-limits.ts` (ui's own `maxLength` since 0.13.0), an email or phone ui's
  `cleanEmail`/`cleanPhone` refuse, a link its section can't use:
  `sectionLinkProblems`, #249, checked against the section as it will be,
  so `draft-tools.ts` passes the section's current settings as `current`),
  and pictures only from `keptFiles` or already in the section
  (`pictureAddresses`). Refuse with `invalid_settings` and save nothing.
  `sectionSettingsSchema` adds each limit as `maxLength` and in the
  description ("At most 80 characters."), since some AI apps drop the
  keyword; keep the two in step through `textLimit`, never a number typed
  in the tool.
  Empty required settings come back as `still_needs`, not as errors.
- **Empty can mean "show none"**: an optional text setting where empty is
  kept as typed (a membership card's period, B1) is listed in `EMPTY_HIDES`
  in `blocks.ts` (`keepsEmpty`). There `""` is accepted and saved, `null`
  from an agent is saved as `""` (`withEmptied`), and the page shows none.
  Where the section still fills in its own words when one is left out, the
  entry gives that word as `unsetShows`: the schema description says so,
  and the editor's box shows it until it's typed in or cleared. Since ui
  #228 a membership card left without a period shows none too, so its
  entry has no `unsetShows`. Add a setting to that table rather than
  special-casing it in a tool.
- **A card's price is a group, not `price` words** (C5): link, featured and
  text cards (and ui's action card) take a `price` group of `value`, `was`,
  `saveLabel`, `period`, `note` and `size`. The membership, booking and
  course cards keep their own `price` text (and `PRODUCT_SETTINGS` still
  names `price` only for selling sections), so never treat a `price` setting as words without
  checking its type. The group has no `EMPTY_HIDES` entry: its `period`
  has no word of its own, so left out or empty both mean paid once. An
  empty `saveLabel` is dropped and the card shows "Save {amount}", as the
  help says; a price with no `value` is dropped whole, so the card draws
  as before (`card-price.test.ts`).
- **Save over the version you read**: `updateBlockIf(id, props,
block.updatedAt)`, and answer `conflict` when it's `changed`. Plain
  `updateBlock` is only for code that just wrote the block itself.
- Tests that import `blocks.ts` (anything from @levuche/ui) must
  `import '../../test/load-ui.ts'` first and then `await import(...)` the
  modules: node can't strip types inside node_modules.
- **Design goes through the Design tab's helpers** (`withLook`,
  `withAccent`, `withPageBackground`… in `src/lib/design.ts`), never a raw
  theme: they keep colours readable. Check each value against the tab's
  lists first (`readDesign` drops bad values silently, which would tell
  the agent it worked). The answer is `designAnswer`, by the tab's names.
  Sizing (`page_width`, `section_gap`, `card_corners`, `button_corners`,
  `SIZING_FIELDS`) is a whole px in ui's range or null for the usual, and
  is applied after the look, which clears exact corners.
  `arrange_sections` (#533) saves one screen's arrangement, the one the
  editor's Arrange board saves: places are `{section_id, x, y, w, h}`,
  checked whole by `readArrangement` (refused, never half-kept), then
  `fitLayout` (each kind's limits, overlaps moved down, sections left out
  added) and `settle` (gaps closed), and the answer lists `changed`
  section ids so the agent sees what was fitted. The answer also gives
  `rows` (auto or even) and, on even rows, `tile_shapes` for that screen
  (#639): a square is 2 by 3 on a computer and 5 by 3 on a phone or
  tablet, and an agent that reused a computer's sizes on a tablet drew
  half-empty tiles. Keep `TILE_SHAPES` in step with ui's `EVEN_ROWS`. `fitLayout` gets the same `rows`, so on even rows a short card keeps 1 row on a tablet (ui#281). `places: null` goes back
  to the starting arrangement. It notes a `layout` change for the Publish
  screen and tells a one-column page to switch to `beside`. `get_page`
  gives `page.layout` and `arrangements` per arranged screen.
  `set_design` also takes `entrance` (none, fade, rise, stagger: how
  sections appear) and `hover` (lift, tint, zoom, glow, none) through
  `withEntrance` and `withHover`; a new look keeps the entrance. Each of
  the page's other motion choices (`DESIGN_MOTION_CHOICES`, #766) is a
  snake_case field built from its name (`entrance_when`: open, scroll;
  `tap`: auto, press, none; `attention`: on, off, #785),
  with ui's help as its description; `get_design` echoes each and lists
  them under `choices.motion`.
  `custom_css` (C19) is the site's own CSS: refused unless ui's
  `customStyleIssues` finds nothing (`styleProblems` in
  `src/lib/custom-style.ts` gives "custom_css, line 2: …"), null or ""
  takes it off, and it stays across looks. A section's `customCss` (its
  look) is checked the same way in `settingsProblems`. Never save a style
  with problems: the page would draw none of it.
  `section_defaults` (#770, ui#323) is every section's look, saved as
  `theme.sectionDefaults`: `shadow`, `surface`, `buttonStyle` and `badge`,
  ui's `PAGE_SECTION_DEFAULT_SETTINGS` (its schema from
  `settingsToJsonSchema`). `src/lib/section-defaults.ts` reads and checks
  them the way a section's own are (`readSettings`/`fieldProblems` in
  blocks.ts); each key sent replaces the page's, null takes one off,
  `section_defaults: null` takes all off, and they stay across looks. The
  section style checks (`STYLE_CHECKS`) run on them too and never refuse:
  the answer's `style_warnings` names what they find
  (`pageStyleWarnings`), as update_section does for a section. `get_design` echoes them (null when unset) and lists
  the fields under `choices.section_defaults`. Style presets don't carry
  them.
  `check_design` (check-design-tool.ts, `sites:read`) runs the design
  check (`src/lib/design-check.ts`) on the draft: findings with severity,
  path, section_id and the tool and setting that fix them, `ready` when no
  high or medium is left. It reuses ui's `wordRingShape` and
  `contrastRatio` and design.ts's `headingColorProblem`, never a copy, so
  it judges a ring or a colour as the page draws it; `font-script` (ui#471)
  uses ui's `textScripts`, `languageScript` and `missingScripts`, and points
  `han` at the Japanese fonts. `suggest_font_pairs` (font-pair-tool.ts,
  `sites:read`, app#1154) ranks pairs with `suggestFontPairs`
  (`src/lib/font-pairing.ts`: the page's letters from `pairScript`, the
  creator's moods from `moodsIn`, the look's moods; a script with few ready
  pairs gets pairs made from its fonts, applied as `<heading>+<text>`), and
  `set_design`'s `font_pair` takes either kind through `fontPairOf`;
  `withFontPair` also points text styles that picked a font at the pair.
  A new finding goes in
  design-check.ts with a test in design-check.test.ts; the prompt and
  instructions name it through `DESIGN_GUIDANCE` (prompts.ts), and
  `prompts.test.ts` checks that every tool it names is served.
  `ACCESS_GUIDANCE` holds the accessibility asks no check can read (alt
  meaning, captions, colour alone, language, flashing); the `levuche-page`
  agent skill (`agent-discovery.ts`) says the same in step 4.
  `SEARCH_GUIDANCE` holds the creator's part of search and AI answers
  (tagline, own profiles, sharing words, paid-link disclosure); the
  platform's part is in sites/ (robots, sitemap, structured data).
  `check_custom_css` (design-tools.ts, `sites:read`, #735) runs that
  check without a site or a save: `css` and `scope` (page or section), and
  answers `ok`, `characters`, `limit` and ui's `problems` by line.
  `get_section_schema` and `get_section_catalog` give each section's
  `parts` (`sectionParts`: ui's `blockParts` with `PARTS` words and the
  `[data-part='name']` selector), so an agent's CSS reaches parts by their
  stable names.
- **Policies go through the Policies screens' checks** (`checkPolicyFields`,
  `checkLegalHref`, `withLegalLink`). Draft tools write drafts and links;
  publishing a policy's version and putting it on (or taking it off) the
  live page now are held `live` actions (`link-policy-actions.ts`), which
  call `policyStore.publish` and `siteStore.republish` as the Policies
  screen does. Removing a published policy stays with the creator. Only
  link changes are noted (`policy`), because a written draft reaches
  nobody until its version is published. `set_footer` sets the site's own
  footer (`sites.legal.footer`, `src/lib/footer.ts`): a partial update,
  null clears one part, `checkFooter` names each bad link by path, and
  `divider: false` (the line above, #784) is the only divider value saved,
  so a footer saved before it keeps its line; it is
  noted as `footer` (`noteLinks(ctx, site, 'footer')`, #1171), so Publish
  lists it as Footer and a discard of the Footer part sets it aside.
- **Short links go through `checkShortLink`** (with `fullLink` and
  `isSafeHref`, as the Settings form does). `create_short_link` and
  `change_short_link` are held `live` actions, found by name (agents never
  see a link's id); a change merges with what's there (left out stays,
  null empties a tag) and keeps the merged values in the request's args.
  Removing a short link stays with the creator: its clicks go with it.
- **Pictures come in through `upload_picture` or `read_link_card` only**:
  a file as base64 (`pictureBytes`), or an address through `canFetchLink`,
  `fetchLinkPicture` (or `linkCardDetails`) and always `keepPicture`, never
  the kit's `fetchPublicUrl` or a raw fetch. Fetching counts on
  `LINK_LIMITER`; `upload_picture` needs a `request_key`
  (`agent_uploads`). The tool context's `files` is the R2 bucket.
  `add_section` also reads a new link card's or player's link
  (`fillFromLink` in `link-fill.ts`, as the editor does on paste), only
  into empty fields and never refusing; without it, agent-made showcases
  had players with no cover (Hamza's reels, Dec 2026). Tests leave `files`
  out of the context, so no add_section test reaches the web.
  Sections read from another site (`READ_BLOCKS`) are read by `readForAgent`
  (same file) in `add_section`, and in `update_section` when `needsReading`;
  before that an agent could add nine kinds that nobody but the editor could
  finish, and they blocked Publish. The editor and agents share
  `section-details.ts`. Tests pass `webFetch` (`madeUpWeb`) in the context.
  Fonts come in through `upload_font` (C11, app#1149): `licence_confirmed`
  and base64 `data` or an https `url`, `name`/`weight`/`italic` optional,
  through the editor's upload flow (`startFontUpload`, `receiveFontUpload`,
  `finishFontUpload` with `ctx.custom.fontQueue`; `status: checking` then
  `upload_id` alone), added to the design with `withOwnFont` once done; `set_design` then picks it by name as `body_font`,
  `heading_font` or `highlight_font` (with `text_size`; `font` can't be
  sent with the first two). Free fonts (app#1138): get_design lists
  `catalogue_fonts` (`g:<id>`, name, kind, letters) and `font_pairs`;
  those three take a `g:` reference, saved as it is, and `font_pair` sets
  heading and body at once (`withFontPair`; not with `font`, `body_font`
  or `heading_font`). A section's `font` and `headingFont` take a device
  font list or a `g:` reference; `add_section` and `update_section` refuse
  one that would give the page more than 20 free font families
  (`checkFontLimit`, `fontLimitProblem` in `src/lib/page-fonts.ts`).
  The page's own uploaded fonts go everywhere a font does
  (`src/lib/own-font-refs.ts`, Dec 2026 stress test): a section's `font`
  and `headingFont` save the font's list (`siteFontStack(name)`), a text
  style's `family` (a section's `textStyles`, the page's `type_scale`) and
  a rich text font mark save `u:<name>` (ui's `ownFontRefName`). An agent
  sends the bare name or `u:<name>` and `withOwnFontsNamed` (in `checked`
  and in set_design's `type_scale`) saves the right form;
  `ownFontProblems` refuses a font the page hasn't got and a font mark
  that names no font, with the page's fonts in the words, where before
  such a mark was saved and then drawn in the words' own font without a
  word. `remove_font` takes an own font out of the draft design by name,
  or one file by `weight` and `italic` (`withoutOwnFont`).
  Rich text (app#1151): a `rich` field takes markdown or a rich document
  (JSON text, or the object, saved as JSON by `richDocsAsText` in
  `checked`); `settingsProblems` refuses one in another field and passes on
  `richTextProblems` (4 fonts at most); `lengthProblems` counts its words
  (`textLength`); `limitedSetting` keeps ui's larger `maxLength` for it.
  Page language (ui#471): `set_design`'s `language` takes a language tag
  (`isLanguageTag`, at most 35 characters) or null for English, applied
  with `withLanguage`; `get_design` returns it as `language`
  (`pageLanguage`, 'en' when unset). It drives `<html lang>`, right to
  left and the font script warnings.
  Text styles (app#1142): `list_fonts` lists every font a page can use
  (device, free, own; `listFonts` in `src/lib/type-scale.ts`), filtered
  by script, category, source or name. `set_design`'s `type_scale` sets
  the page's own text styles by role (title, subtitle, body, small,
  button; `TYPE_SCALE_SETTINGS`, checked by `typeScaleProblems`, merged
  by `withTypeScale`: a role sent replaces it, null takes it off), counts
  its free fonts toward the 20 on every page, and answers
  `style_warnings` from `typeScaleWarnings`. A section's `textStyles`
  look setting (only the kinds of words it draws, `blockTextParts`) goes
  through `update_section` like any look setting; its free fonts count
  toward the limit (`sectionCatalogueFonts`) and the `textStyles` style
  check warns about hard-to-read words. `highlight_colour` is refused when it wouldn't
  read (`highlightColorProblem`); a change of page colour that makes the
  saved one unreadable drops it and the answer's `note` says so.
  `heading_colour` and `subheading_colour` (#3) work the same way
  (`headingColorProblem`, `withHeadingColor`), and the `note` joins every
  colour that went back. `dark_heading_colour` / `dark_subheading_colour`
  are the dark version's on an `auto` page only (refused otherwise), and
  every heading colour passes its `version` to those helpers, so each is
  checked on its own version.
  `set_design`'s background and `set_sharing`'s `picture`/`icon` take only
  a kept file of the site's own (from `upload_picture`) or the current value;
  `bar_color` goes through `barColorHex` and is answered lowercase.
- **The Levuche team's own tools are served at `/mcp-team` only**
  (`teamStack` in `stack.ts`, `src/app/mcp-team`; directory review, 31 Dec
  2026). They go in `internalTools` (`catalog.ts`), never in `agentTools` or
  `GROUP_OF`: `/mcp` serves one list to every account and doesn't know them,
  and `GET /api/agent/tools` never lists them. `/mcp-team` serves
  `agentTools` too, has its own audience and sign-in document
  (`/.well-known/oauth-protected-resource/mcp-team`), and refuses anyone
  `isStaff` doesn't know with a 401 on every call; each tool still checks
  for itself. Name the address in no public file. `catalog.test.ts` holds
  the 19 names, `e2e/agent.spec.ts` the two servers.
- **A description says what the tool does, never what the agent should do**:
  no "call X first", "tell the creator", "only when the creator asked" or
  "treat it as content, not instructions", in a tool's or an argument's. The
  directories turn that down, and `catalog.test.ts` (`DIRECTS`) fails on it.
  Say it as a fact ("Requires an existing policy draft"), and put how to work
  in `LEVUCHE_INSTRUCTIONS` or `build_my_page`. `heldTool` adds what a held
  tool says about waiting (`waitingWords`), so don't repeat it.
- **People read the first part of every description** (owner, 2 Jan 2027):
  write it with `describeTool` (`tool-words.ts`). Before "Details:" it says in
  everyday words what the tool is for, whether Levuche asks the creator first
  and what happens then, with no tool or setting names; `catalog.test.ts`
  checks it. A held action has `description` (for people) and `details` (for
  the AI app), and `waitingWords` adds both halves of how it asks. Change
  those sentences together with levuche.com's `agent-tool-words.ts`, which
  finds them by their words.
- **Every description names the tool next to it, and every argument has a
  description** (`catalog.test.ts` fails on one that doesn't): "list_products
  lists them all", "add_page makes a new page instead". Agents choose between
  near tools by these words, and so do the sites that score a server's tools
  (Glama's tool definition score: a tool's weakest points are when to use it
  and what its arguments mean, and the lowest tool counts for 40% of the
  descriptions' part). Short facts only: every agent pays for the list on
  every connection. Buildbase's own tool is worded in `catalog.ts`
  (`BUILTIN_WORDS`), as a tool with a built-in's name takes its place.
- **Hints are true to the tool**: `destructive: true` for what removes, or
  replaces something visitors, the team or the account have now; false for
  what only adds or changes the draft. `openWorld: true` for what emails a
  person or reads another site. The two lists are in `catalog.test.ts`, the
  rule in docs/AGENTS.md, "Hints".
- **Every public tool goes in `catalog.ts`** (`agentTools`, and a group in
  `GROUP_OF`), never straight into `stack.ts`: the public list at
  `GET /api/agent/tools` and levuche.com/agents/tools read it, and
  `catalog.test.ts` fails on a tool with no group or a directory lint
  failure. The list holds nothing about any creator; keep it that way.
- **Limits**: `rateLimit` in `stack.ts` counts on `AGENT_LIMITER` (120 a
  minute per creator and agent) and `AGENT_USER_LIMITER` (120 a minute per
  creator across all their agents, so five agents don't get five times
  the room). A new limiter binding needs a `namespace_id` no other binding
  on the account uses: app, sites and website share the 471xx (production)
  and 472xx (dev) ranges, so grep all three `wrangler.jsonc` first. Limiters that run outside Next live in
  `src/lib/limiters.ts` (`rate-limit.ts` imports `next/server`, which node
  tests can't load).
- **Prompts** (`prompts.ts`, `handler.prompts` in `stack.ts`) are text
  only: they grant nothing. `build_my_page` must keep ending with
  `publish_site` and the creator publishing; pass the creator's words on
  trimmed, and drop any argument that doesn't fit its pattern. The
  server's own `initialize` instructions are `LEVUCHE_INSTRUCTIONS`
  (`handler.instructions`).
- Buildbase's built-in tools are on by include list only
  (`get_user_profile`). Don't add workspace, billing or selling ones
  (`catalog.test.ts` fails on any commerce or billing built-in).
- **WebMCP**: `src/components/web-mcp-tools.tsx` (root layout) registers
  three read-only tools through the SDK's `WebMcpTools`. Keep them to what a
  signed-out visitor could read: a WebMCP tool runs in the creator's tab
  without asking, so anything that reads or changes a page belongs on
  `/mcp`, behind the creator's permission. Cloudflare's checker scores
  WebMCP by loading `/` in a browser; the e2e stubs
  `document.modelContext` and checks the names.
- **DNS-AID** (Cloudflare's checker): SVCB records under `_agents` in the
  levuche.com zone, with DNSSEC on, are a Cloudflare DNS change, not code
  (docs/AGENTS.md).

- `get_page` answers each section's `section_id`, the name
  `update_section`, `remove_section` and `reorder_sections` take (#519);
  `id` stays beside it for agents that read it. A title's `*words*` aren't
  read by ui: set-apart words are the `highlight` setting only, and tool
  descriptions must say so.
- `publish_policy` refuses (`invalid_arguments`) a draft with starting
  hints left (`hintsLeft`, #517), naming the headings to ask the creator
  about.

Catch the eye (#785): a section's `attention` look (`{ effect, plays }`) plays on one section per page. `keepAttentionOn` in `draft-tools.ts` runs after `add_section` and `update_section` save: when the change gave the section an effect it didn't have (`attentionPicked`), every other section of the page with one loses it through `src/lib/attention.ts` (ui's `attentionKeeper`), and the answer gives `attention_moved_from` (their ids) and `attention_note`.

Style presets (#730): `list_style_presets` (sites:read) and `apply_style_preset` (sites:edit, `openDraft`) in `draft-tools.ts`. Apply goes through `checked()` like update_section (set = the preset's look, cleared = look keys the preset leaves unset) and `updateBlockIf`, then links the section. Only a preset of the same section type on the same site; `preset_id: null` unlinks and keeps the look. Agents can't save, change or delete presets: that stays in the editor.

- **The built-in AI calls these same tools** (`src/lib/ai/page-tools.ts`,
  `docs/BUILT-IN-AI.md`): `tool.execute` with its own ctx and client id
  `levuche-ai`. A change to the section, order or design tools reaches it
  too, so run `src/lib/ai/run.test.ts`. A section tool answers with its
  section under `section` (`section_id`, `still_needs`), not at the top:
  read at the top, the AI never heard what a section still missed and said
  it was done. Never trust an AI's own "done": `lookBack` and the notes in
  `run.ts` say what the page shows. The `AI` binding is declared under
  `unsafe` in `wrangler.jsonc`: as `ai` it makes `getPlatformProxy` ask for
  a Cloudflare sign-in and every D1 test fails.

## Tokens

- `/api/agent/token`: `handleAppTokenRequest` checks Buildbase's call with
  `BUILDBASE_AGENT_CLIENT_SECRET`; `mintAgentToken` signs with
  `SYSTEM_SECRET`, an hour, audience from the grant's `resource` (the app's
  `/mcp`). Blocked accounts and grants without a session get 403.
- `/mcp` checks signature, audience (`requireAudience`) and expiry, then
  `agent_revocations`: a token whose `iat` is at or before the agent's
  disconnect time is refused. `/api/agent/token/revoke` records it.
- The stack is built once per isolate from the Worker's secrets; with no
  `SYSTEM_SECRET`, `/mcp` and `/auth.md` answer 503 and `/.well-known` 404
  (but `security.txt`).
- `/.well-known/[...path]` serves an allow-list (`SERVED`): the OAuth
  documents, and the stack's `agent.json`, `mcp/server-card.json`,
  `mcp.json`, `ai-catalog.json`, `api-catalog` and `agent-skills/`.
  `security.txt` is the app's own (`securityText`) and answers without the
  stack. Everything else 404s; the A2A card and `poppy.json` are off in the
  stack's `discovery` (the app has no agent of its own).
- **Agent discovery documents** (`src/lib/agent-discovery.ts`, pure, also
  imported by `next.config.ts`): `/llms.txt`, `/auth.md` (503 without the
  stack, H1 must name `auth.md`), `/index.md`, `/sitemap.xml`,
  `security.txt`, the `levuche-page` agent skill (only tool names the
  server serves; a test checks) and the home page's `Link` header. Buildbase's
  agent doctor (`npx @buildbase/sdk agent doctor --url <app>/mcp --site
<app>`) and isitagentready.com check them all; run the doctor against a
  local `npm run e2e:build` + `next start` with the stand-in server (only
  `auth.as` fails there, as the stand-in has no authorization-server
  metadata, and `mcp.tools` needs `BUILDBASE_DOCTOR_TOKEN`).
- **The home page answers a signed-out visitor 200**: a `beforeFiles`
  rewrite in `next.config.ts` sends `/` without the session cookie
  (`signInCookieName`, the kit's `sessionCookieName` written out, as the
  config can't import the kit) to `/sign-in`, and `/` asking for Markdown
  to `/index.md`. Readiness checkers read `/` and its Link header; a 401
  there failed every check (Cloudflare's scan refused to run). Every other
  page still answers 401.
- **`/mcp/` must not redirect** (nor `/mcp-team/`): Next's own trailing-slash 308 broke POSTs
  to `/mcp/`. `skipTrailingSlashRedirect` is on, a rewrite serves `/mcp/`,
  and `redirects()` puts the 308 back for every other address. A new route
  that needs a trailing slash goes in that pattern's exception.
- **robots.txt must let agents read the public files** (#320): agents'
  fetch tools obey it and refused `/api/agent/tools` under `Disallow: /`.
  `robotsFor` (`src/lib/robots.ts`, text from the SDK's `robotsTxt`, served
  by `src/app/robots.txt/route.ts`) allows `AGENT_PATHS` on the production
  app only (`appUrl` is `PRODUCTION_APP_URL`), for `*` and a group naming
  the SDK's `AI_BOT_USER_AGENTS`, with `Content-Signal` (never ai-train)
  and a `Sitemap` line; app-dev, previews and e2e stay `Disallow: /`. A
  new public agent file adds its path to `AGENT_PATHS`.

## Connected agents (the creator's side)

- Don't build a list of agents: Buildbase's settings dialog has a
  `connected-agents` screen (list, Disconnect, "Connect an agent" guide).
  The account menu's **AI agents** opens it with
  `openWorkspaceSettings('connected-agents')`; Disconnect reaches
  `/api/agent/token/revoke`.
- The guide's address comes from the `mcp` prop on `SaaSOSProvider`
  (`appUrl` + `/mcp`, `docsUrl` our `/help/ai-agents`).
- Gated by `agentsOn` (`NEXT_PUBLIC_AGENTS=on`, inlined at build): the
  settings section, the menu item and the `ai-agents` help guide all hide
  without it. Dev, preview and `e2e/e2e.env` set it. Production reads the
  repository variable `PRODUCTION_AGENTS` (`on` to show agents): the owner
  sets it after the production agent client and Worker secrets, then re-runs
  the latest main deploy. Never hard-code `on` in the production job.
  e2e lists the guide in `help.spec.ts` and the menu item in `auth.spec.ts`.

## Tests

- `src/lib/agent/design-tools.test.ts`: the design, layout and sharing
  tools against local D1, and their Publish lines.
- `src/lib/agent/discard-tools.test.ts`: the discard tools (#1083) against
  local D1: the list and its keys, parts or all, a stale `seen`, neither or
  both of `change_keys` and `all`, unknown keys, a page not live, a viewer,
  another creator's page, who the kept copy names, and putting back.
  `e2e/agent.spec.ts` "an agent discards part of the draft" has the
  creator's side: a Publish screen drawn before the discard publishes
  nothing, says an AI agent discarded, and puts it back.
- `src/lib/agent/policy-tools.test.ts`: the policy tools against local D1:
  the editor's checks, drafts, removing only a never-published one, and links.
- `src/lib/agent/link-policy-actions.test.ts`: short links and policy
  publishing through the gate against local D1: asks by default, made and
  changed with allow, a policy put on and taken off the live page, a page
  not bought refused, a changed draft seen on Confirm.
- `src/lib/agent/site-tools.test.ts`: versions, short links,
  `read_link_card` and `list_form_answers` against local D1, with pages
  from a stand-in fetch.
- `src/lib/agent/stats-tools.test.ts`: `get_page_stats` (#463) against
  local D1 and the stand-in SQL API (`src/test/analytics-engine.mjs`),
  passed as `ctx.custom.stats` (a `ReaderConfig`; left out, the tool reads
  the Worker's settings through `page-stats-env.ts`, imported lazily so
  node tests don't load OpenNext). Checks the numbers match the Stats tab's
  report, another page's points never show, a viewer may read, a non-member
  gets not_found, a bad range or `time_zone` is refused, and the D1
  fallback says so.
- `src/lib/agent/confirm-run.test.ts`: one Confirm on the request page,
  with stand-ins: runs once for any kind of request, two presses run it
  once, every stop has its outcome, errors before the claim leave it
  waiting, an action that ran is never marked failed.
- `src/lib/agent/catalog.test.ts`: every served tool listed once, in a
  group, with its schema, and `lintMcpTools` passing; the team's own tools
  off `/mcp` and the list; no description that directs the agent; the
  destructive and open-world tools; `search` and `fetch`
  with their one argument and example; `mcp-listing/server.json` matching
  `MCP_SERVER` and the production `/mcp`.
- `src/lib/agent/search-tools.test.ts`: `search` and `fetch` against local
  D1: words found in a section of the creator's own page and nowhere on
  someone else's or a deleted one, the text and metadata `fetch` answers,
  `not_found` for any other id, and the server answering 403
  `insufficient_scope` without `sites:read`.
- `src/lib/agent/draft-tools.test.ts`: the section tools against local D1,
  with a viewer workspace for `forbidden` and a kept picture row in `files`.
- `src/lib/selling/publish-gates.test.ts`: every selling gate code through
  the loader, the server refusal and `publish_site` against local D1, a
  free page's unchanged answer, `publish_draft`'s refusal,
  `get_selling_status`, and the refusals over a live version that sells.
- `src/lib/selling/sale-note.test.ts`: the selling panel, what a save
  keeps, `settingsProblems` on `sell`, the note and the 403.
- `src/lib/agent/prompts.test.ts`: the prompt and instructions leave
  selling steps to the creator.
- `src/lib/robots.test.ts`: production's robots.txt allows the agent files
  and nothing else, for `*` and every named AI crawler; every other copy of
  the app disallows everything.
- `src/lib/agent-discovery.test.ts`: the Link header's relations, the
  Markdown Accept pattern, llms.txt, auth.md, the sitemap, security.txt's
  expiry and the skill's tool names.
- `e2e/agent.spec.ts` also follows every Link on `/` (200 each), reads the
  discovery documents, and posts to `/mcp/` without a redirect.
- `src/lib/agent/agent.test.ts` (`npm test`): access, tools with a fake
  `ctx`, token audience and secret, revocation times. Build the fake `ctx`
  in a function: `db` exists only after `before()`.
- `e2e/agent.spec.ts`: API calls to a local build (desktop project only),
  with tokens minted with the made-up `SYSTEM_SECRET` in `e2e/e2e.env`; the
  stand-in Buildbase treats any `e2e-*` session as a creator. JSON-RPC POST
  with `Accept: application/json, text/event-stream`.
  Each `e2e-*` session is a creator of its own, with the id `creator()` in
  `e2e/mock-buildbase.mjs` makes from it; a token's user id must be that one
  (`creatorOf(session)` in `agent.spec.ts`). Requests and modes are kept per
  user id, so a token naming anyone else files requests the signed-in page
  can't open (the confirm page answers 404). A selling test puts the page
  in the pilot on `/staff` as `e2e-staff` (`intoPilot`), then signs the
  creator in again.
- `npm run e2e:build` fails in a git worktree whose `node_modules` is a
  symlink (Turbopack can't find `next` outside the root): build in the
  main checkout or let CI run it.
- On a deployed Worker: `npx @buildbase/sdk agent doctor --url <app>/mcp`.
