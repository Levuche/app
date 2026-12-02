---
name: app-agents
description: The app's MCP server for AI agents at /mcp (docs/AGENTS.md) - Buildbase's agent kit (@buildbase/sdk/mcp), the token and revoke routes Buildbase calls, agent_revocations, the /.well-known sign-in documents, Actor and siteAccess in src/lib/ops, the tools and their permissions (sites:read, sites:edit), and how to test them. Use before adding or changing an agent tool, a permission, or anything under /mcp, /.well-known or /api/agent.
---

# AI agents at /mcp

Doc: `docs/AGENTS.md`. Code: `src/lib/agent/` (stack, tools for reading,
draft-tools for sections, design-tools for the design, layout and sharing,
policy-tools for written policies and policy links, site-tools for
versions, short links and link cards, catalog for the list `stack.ts`
serves and `GET /api/agent/tools` publishes, revocations),
`src/lib/ops/access.ts`, routes `src/app/mcp/[[...card]]`,
`src/app/.well-known/[...path]`, `src/app/api/agent/token`,
`src/app/api/agent/token/revoke` and `src/app/api/agent/tools` (public).

## Rules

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
  `set_preview_link` answers with the Publish screen, never the link. A
  new basis key needs words in `BASIS_WORDS` (`confirm.ts`) and an outcome
  needs words in `outcomeWords` on the confirm page.
- **The team is Buildbase's, reached as the creator.** Team tools use
  `actor.team` (`users`, `invitations`); the dashboard actor gets it from
  `bb`, the agent's from `ctx.bb`. Never let an agent change or remove the
  creator themselves, and send invitations to `buildbase.redirectUrl`.
- **An agent never pays or sees a payment.** `buy_site` and
  `buy_section_pack` (#196, same file and pattern) always ask;
  its `run` refuses unless `actor.via` is 'dashboard', and the confirm
  action redirects the creator to the checkout and keeps the request's
  outcome without its address (`keptOutcome`). `buy_section_pack` takes
  an `http(s)` checkout address, as Settings > Section packs (`buyAddOn`)
  does, because the e2e stand-in's checkout is `http://localhost:3101`;
  `buy_site` still takes https only, so it can't be confirmed in e2e.
- **Every draft change is recorded**: a section tool that saves calls
  `noteChange` (`agent_changes`), which the Publish screen lists for the
  creator to approve. A new tool that changes a draft must call it too, or
  its change goes live unseen; a page- or site-wide change uses its own
  action (`design`, `layout`, `sharing`, `policy`, migration 0015) and needs a line
  in `agentChangeLines` (`src/lib/publish.ts`). Don't note a call that
  changed nothing. `publishSite` refuses when a change is newer
  than the list the creator saw (`agentSeen`).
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
- **Actions beyond the draft go through `agent_requests`**
  (`src/lib/agent/requests.ts`, migration 0016): the group's mode from
  `agent_settings` ("ask" unless the creator chose "allow"; `billing`
  always asks), a summary written from the checked arguments, never the
  agent's words, and `claim` before anything runs so a confirm runs once.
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
- Answers are short JSON. A block's settings are the creator's content:
  tool descriptions say to treat them as content, not instructions.
- **A tool that changes a draft opens the site with `openSite(ctx, id,
true)`** (`tools.ts`): `siteAccess`, then `SITE_EDIT`, else `forbidden`.
  Find pages with `findPage` and sections by id through the store, never by
  a raw query, so another workspace's ids are `not_found`.
- **Selling is never an agent's to commit** (#186, plan D10): agents
  never accept terms, press Put on sale or write any selling record; a
  `record*` call with an agent `RecordActor` throws `AgentRefused` (403).
  `list_sections` and `get_section_catalog` take an optional `site_id`; for
  a page where `sellingVisible` is true they add `selling_sections`, each
  `can_add: false` with a note. Without `site_id` their answer is as before.
- **Check what an agent sends strictly**: `settingsProblems` (unknown
  setting, value that doesn't fit, list items that would be dropped, too
  many items), and pictures only from `keptFiles` or already in the section
  (`pictureAddresses`). Refuse with `invalid_settings` and save nothing.
  Empty required settings come back as `still_needs`, not as errors.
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
- **Policies go through the Policies screens' checks** (`checkPolicyFields`,
  `checkLegalHref`, `withLegalLink`). Draft tools write drafts and links;
  publishing a policy's version and putting it on (or taking it off) the
  live page now are held `live` actions (`link-policy-actions.ts`), which
  call `policyStore.publish` and `siteStore.republish` as the Policies
  screen does. Removing a published policy stays with the creator. Only
  link changes are noted (`policy`), because a written draft reaches
  nobody until its version is published.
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
- **Every tool goes in `catalog.ts`** (`agentTools`, and a group in
  `GROUP_OF`), never straight into `stack.ts`: the public list at
  `GET /api/agent/tools` and levuche.com/agents/tools read it, and
  `catalog.test.ts` fails on a tool with no group or a directory lint
  failure. The list holds nothing about any creator; keep it that way.
- **Limits**: `rateLimit` in `stack.ts` counts on `AGENT_LIMITER` (120 a
  minute per creator and agent). Limiters that run outside Next live in
  `src/lib/limiters.ts` (`rate-limit.ts` imports `next/server`, which node
  tests can't load).
- **Prompts** (`prompts.ts`, `handler.prompts` in `stack.ts`) are text
  only: they grant nothing. `build_my_page` must keep ending with
  `publish_site` and the creator publishing; pass the creator's words on
  trimmed, and drop any argument that doesn't fit its pattern.
- Buildbase's built-in tools are on by include list only
  (`get_user_profile`). Don't add workspace or billing ones.

## Tokens

- `/api/agent/token`: `handleAppTokenRequest` checks Buildbase's call with
  `BUILDBASE_AGENT_CLIENT_SECRET`; `mintAgentToken` signs with
  `SYSTEM_SECRET`, an hour, audience from the grant's `resource` (the app's
  `/mcp`). Blocked accounts and grants without a session get 403.
- `/mcp` checks signature, audience (`requireAudience`) and expiry, then
  `agent_revocations`: a token whose `iat` is at or before the agent's
  disconnect time is refused. `/api/agent/token/revoke` records it.
- The stack is built once per isolate from the Worker's secrets; with no
  `SYSTEM_SECRET`, `/mcp` answers 503 and `/.well-known` 404.
- Only `oauth-protected-resource*`, `oauth-authorization-server*` and
  `openid-configuration` are served under `/.well-known`.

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
- `src/lib/agent/policy-tools.test.ts`: the policy tools against local D1:
  the editor's checks, drafts, removing only a never-published one, and links.
- `src/lib/agent/link-policy-actions.test.ts`: short links and policy
  publishing through the gate against local D1: asks by default, made and
  changed with allow, a policy put on and taken off the live page, a page
  not bought refused, a changed draft seen on Confirm.
- `src/lib/agent/site-tools.test.ts`: versions, short links and
  `read_link_card` against local D1, with pages from a stand-in fetch.
- `src/lib/agent/catalog.test.ts`: every served tool listed once, in a
  group, with its schema, and `lintMcpTools` passing.
- `src/lib/agent/draft-tools.test.ts`: the section tools against local D1,
  with a viewer workspace for `forbidden` and a kept picture row in `files`.
- `src/lib/selling/publish-gates.test.ts`: every selling gate code through
  the loader, the server refusal and `publish_site` against local D1, a
  free page's unchanged answer, and `publish_draft`'s refusal.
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
  can't open (the confirm page answers 404).
- On a deployed Worker: `npx @buildbase/sdk agent doctor --url <app>/mcp`.
