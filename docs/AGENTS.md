# AI agents

A creator can connect an AI agent (Claude, ChatGPT or any app that speaks
MCP) to Levuche and have it work on their pages, through the MCP server at
`https://app.levuche.com/mcp` (`app-dev.levuche.com/mcp` for dev). It is
built with Buildbase's agent kit (`@buildbase/sdk/mcp`).

## How an agent gets in

1. The agent reads `/.well-known/oauth-protected-resource/mcp`, which names
   Buildbase as the sign-in server and the permissions (`sites:read`,
   `sites:edit`). The app also serves Buildbase's own sign-in document at
   `/.well-known/oauth-authorization-server`.
2. The creator signs in with Buildbase and allows the agent the
   permissions it asks for (consent is Buildbase's screen).
3. Buildbase calls `POST /api/agent/token` with the Levuche agent client's
   secret. The app mints the agent's token: signed with `SYSTEM_SECRET`, for
   `/mcp` only (its audience), lasting an hour, with the creator's
   Buildbase session sealed inside. Blocked accounts get none, and nor do guests
   (#1108, `isGuestGrant`): they are told "Save your page first, then
   connect an agent." A guest who confirms an agent's buy request goes to
   the email step first, as at Buy.
4. On every call to `/mcp` the token is checked (signature, audience,
   expiry), then `agent_revocations` (migration 0012): a token minted before
   the creator disconnected that agent is refused.
5. When the creator disconnects the agent, Buildbase calls
   `POST /api/agent/token/revoke` and the app notes the time.

Both secrets are Worker secrets ([DEPLOY.md](DEPLOY.md)). Until they are
set, `/mcp` answers 503 and the documents 404. The console steps are the
owner's (agent client, token and revoke addresses, the permissions on the
Agent readiness tab).

## How an agent finds the server

The home page (`/`) sends a `Link` header naming the documents below, and
answers a signed-out visitor with the sign-in screen and a 200 (a rewrite to
`/sign-in` in `next.config.ts`), so agents and readiness checkers can read
it. Every other page still answers a signed-out visitor with a 401. Asked
for Markdown (`Accept: text/markdown`), `/` answers `/index.md`.

| Address                                         | What it is                                          | Built by                                   |
| ----------------------------------------------- | --------------------------------------------------- | ------------------------------------------ |
| `/llms.txt`                                     | What the app is and where an agent starts           | `src/lib/agent-discovery.ts`               |
| `/auth.md`                                      | How an agent signs in (503 until agents are set up) | `src/lib/agent-discovery.ts`               |
| `/index.md`                                     | The home page as Markdown                           | `src/lib/agent-discovery.ts`               |
| `/sitemap.xml`                                  | The public agent files                              | `src/lib/agent-discovery.ts`               |
| `/robots.txt`                                   | Below                                               | `src/lib/robots.ts`                        |
| `/.well-known/security.txt`                     | Where to report a security problem (GitHub)         | `src/lib/agent-discovery.ts`               |
| `/.well-known/agent.json`                       | The site's agent manifest                           | the agent stack                            |
| `/.well-known/mcp/server-card.json`, `mcp.json` | The MCP server card                                 | the agent stack                            |
| `/.well-known/ai-catalog.json`, `api-catalog`   | The AI and API catalogs                             | the agent stack                            |
| `/.well-known/agent-skills/`                    | The `levuche-page` skill                            | the agent stack, from `agent-discovery.ts` |

Every page also registers three read-only WebMCP tools with the browser
(`document.modelContext.registerTool`, `src/components/web-mcp-tools.tsx`
in the root layout): `get_levuche_mcp_server`, `read_levuche_agent_guide`
(`/llms.txt`) and `open_levuche_sign_in`. They read or change no page: an
agent in a signed-in tab gets nothing it couldn't get signed out, and works
on pages only through `/mcp` with the creator's permission.
isitagentready.com loads `/` in a browser to find them.

Nothing else under `/.well-known` is answered (no A2A card: the app has no
agent of its own). An MCP client posting to `/mcp/` reaches the server;
every other address ending in `/` still redirects to the one without.
Buildbase's agent doctor
(`npx @buildbase/sdk agent doctor --url https://app.levuche.com/mcp --site https://app.levuche.com`)
and Cloudflare's isitagentready.com check all of it.

Agents' fetch tools obey robots.txt, so production's `robots.txt` allows
the public files an agent reads first (`AGENT_PATHS`: `/.well-known/`,
`/mcp/server-card`, `/api/agent/tools`, `/llms.txt`, `/auth.md`,
`/index.md`, `/sitemap.xml`) and disallows the rest, for every robot and for
a group naming the known AI crawlers, with a `Content-Signal` that never
allows training (`src/lib/robots.ts`, #320). app-dev and previews still
disallow everything.

## Where the creator connects and disconnects

The account menu's **AI agents** opens the app's own screen, `/agents`
(`src/app/(app)/(main)/agents/`): the creator's Ask or Allow choice per group
(below) and what agents asked for lately. Its **See and disconnect your
agents** opens Buildbase's own **Connected agents** screen
(`openWorkspaceSettings('connected-agents')`). It lists each agent with
what it may do and when it was allowed, and **Disconnect** ends its grant
(step 5 above). Its **Connect an agent** guide gives the address to paste
into ChatGPT, Claude or another AI app: the `mcp` config on
`SaaSOSProvider` in `src/components/buildbase-provider.tsx`, `appUrl` +
`/mcp`, with the help guide `docs/help/ai-agents.md` as "Learn more".

The page editor's bar also has **Ask an AI agent**
(`src/app/(app)/sites/[workspaceId]/edit/ask-agent.tsx`, the text in
`src/lib/ask-agent.ts`), for those who may edit: a side sheet of four steps
(connect your AI app, with the address to copy; ask it to work on this
page, with a prompt naming the page's name, address and `site_id`; see what
it changed, with Reload and the preview link while one is working; check
and publish, which opens the editor's Publish). The steps a creator has
finished are kept in their browser (`levuche.askAgent.<workspaceId>`), and
the button says "2 of 4" while they're part way.

All of this (the screen, the menu item, the guide and the editor's Ask an AI agent) shows only when the
build sets `NEXT_PUBLIC_AGENTS=on` (`agentsOn` in
`src/lib/buildbase-config.ts`): the dev and preview workflows and
`e2e/e2e.env` do. Production builds with it only when the repository
variable `PRODUCTION_AGENTS` is `on` (Settings > Secrets and variables >
Actions > Variables). Set it after production's agent client and both
Worker secrets are in place, then re-run the latest production deploy so
the build picks it up. Clearing it and re-running turns agents off again.

## What an agent can do

Each tool acts as the creator, through `src/lib/ops/access.ts`: `Actor`
(who, and through which agent) and `siteAccess` (the site, checked with
the creator's own Buildbase session, `not_found` for anyone else's). It
never reads the dashboard's cookie.

| Tool                         | Permission      | Does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ---------------------------- | --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `list_sites`                 | `sites:read`    | The creator's pages: id, name, address, status, draft news                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `get_page`                   | `sites:read`    | One page of a draft: its sections, in order, with settings                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `list_pages`                 | `sites:read`    | A site's pages in the menu's order, removed ones too: page_id, name, path, address, in the menu or not, live or not (#1499)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `add_page`                   | `sites:edit`    | Adds a page after the others, out of the menu unless `in_menu`; up to ten                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `copy_page`                  | `sites:edit`    | Copies a page with its sections, without what it sells                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `update_page`                | `sites:edit`    | A page's name, address, whether it's in the menu, its place, whether it's Home, and what its link says when shared                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `remove_page`                | `sites:edit`    | Takes a page off the draft; visitors keep it until the next publish                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `put_back_page`              | `sites:edit`    | Brings a removed page back until the next publish                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `search`                     | `sites:read`    | The creator's pages and sections whose words match: id, title, address                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `fetch`                      | `sites:read`    | One page or section from `search` as plain text, with its details                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `list_sections`              | `sites:read`    | The sections a page can hold: type, name, what each shows; with a `site_id`, also that page's selling sections (added never on sale)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `get_section_schema`         | `sites:read`    | What one section holds as JSON Schema (from @levuche/ui), and the names of its look settings (`look: true` gives those too), the parts it draws, by the names custom style reaches, and `help_url`, its help page on levuche.com (#471); a selling section's needs its `site_id`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `get_section_catalog`        | `sites:read`    | Every section with its settings in a few words each, in one call; `site_id` as `list_sections`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `add_section`                | `sites:edit`    | Adds a section to a page of the draft, at the end or a place                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `update_section`             | `sites:edit`    | Changes some settings of a section; `null` empties one                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `remove_section`             | `sites:edit`    | Takes a section out of the draft                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `reorder_sections`           | `sites:edit`    | Puts a page's sections in a new order (every id, once)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `list_style_presets`         | `sites:read`    | The site's style presets: name, section type, settings, the sections that follow each and what each sets its own way                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `apply_style_preset`         | `sites:edit`    | Makes a section follow a preset of the same type (its look becomes the preset's, words stay); `null` stops following                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `upload_picture`             | `sites:edit`    | Keeps a picture with the site's own: its file, or an address                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `read_link_card`             | `sites:edit`    | A link's title, description, picture and icon for a card                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `get_design`                 | `sites:read`    | The design, each page's layout, sharing words, every choice                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `list_fonts`                 | `sites:read`    | Every font a page can use: device, free (`g:<id>`, letters, weights, pairs) and the site's own; filter by script, category, source or name                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `set_design`                 | `sites:edit`    | Look, light or dark, two colours, fonts for words and headings, text size, page background, page width, space between sections, exact corners, how sections appear, hover, even rows, the menu between pages, custom CSS, every section's shadow, card, button and badge look                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `upload_font`                | `sites:edit`    | Checks and keeps a font file (WOFF2, WOFF, TTF or OTF, as data or a public https url) once the creator confirms its licence, says what it holds, and adds it to the design's own fonts; `upload_id` finishes one still being checked                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `remove_font`                | `sites:edit`    | Takes one of the site's own uploaded fonts out of the draft design, by name (every file) or one file by `weight` and `italic`; a page font that used it goes back to the usual one                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `set_page_layout`            | `sites:edit`    | A page beside (profile column) or in one column                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `arrange_sections`           | `sites:edit`    | Where a page's sections sit on one screen's 10-column grid, fitted to each kind's sizes; null starts over. Answers `rows` and, on even rows, that screen's `tile_shapes`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `set_sharing`                | `sites:edit`    | Sharing title and description, link tagging, sharing picture, bar colour, icon                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `check_custom_css`           | `sites:read`    | Checks CSS for a page or a section, line by line, as `set_design` and `update_section` would; saves nothing                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `check_design`               | `sites:read`    | The design check on the draft (`src/lib/design-check.ts`): words that don't read on their colour, a small or soft photo, ring words too small or doubling their separator, a badge pinned over a section's words, the starting look, too many fonts, no sharing title, a name in its own colour too faint to read, link words that don't say where they go, a picture described by its file name, a page written in a non-Latin script but set to a Latin language, a page font without the letters of the page's words or language (`font-script`, ui#471), no intro line under the creator's name, no links to the creator's own profiles, a picture not described where no words sit beside it (`picture-not-described`), a section's own colours too faint, a custom style that hides the keyboard's focus outline (`focus-outline-hidden`, #734). Each finding has a severity, where it is and the tool and setting that fix it; `ready` when nothing high or medium is left. Reads only |
| `suggest_font_pairs`         | `sites:read`    | Pairs of free fonts for headings and words (app#1154), best first, with the letters the page needs (its language, or the script most of its words are in), suited to the mood the creator asks for and the page's look; each with why it fits, sample words in the page's script and what `set_design` takes to apply it. The agent shows them and applies the one the creator picks with `font_pair` (a ready-made pair or two free fonts joined by `+`), which also points the page's text styles at the pair. Reads only                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `list_policies`              | `sites:read`    | Written policies, links to the creator's own, the kinds, the site's own footer                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `get_policy`                 | `sites:read`    | One written policy's draft or newest version, its versions                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `create_policy`              | `sites:edit`    | Starts a written policy as a draft (one of each kind)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `update_policy`              | `sites:edit`    | Changes a policy's draft: title, description, address, text                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `discard_policy_draft`       | `sites:edit`    | Back to the newest published version                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `remove_policy`              | `sites:edit`    | Removes a policy that was never published                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `set_policy_link`            | `sites:edit`    | Links (or unlinks) the creator's own policy page elsewhere                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `set_footer`                 | `sites:edit`    | The site's own footer: small links, copyright line ({year} for this year), credits, layout; null clears one                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `get_selling_status`         | `sites:read`    | Where selling stands: seller, Seller terms, sections on sale, the draft's selling sections, the fee's parts (never a number)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `list_products`              | `sites:read`    | The page's download products, drafts included: id, title, slug, status, price in cents, whether it has files. Owner and admins                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `get_product`                | `sites:read`    | One download product: its words, status, price and file releases. Owner and admins                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `save_product`               | `sites:edit`    | Makes a draft download (title, slug, summary, description, fixed or buyer-chosen price) or changes one still in draft. Never publishes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `upload_product_file`        | `sites:edit`    | One file for a download, from a public https url (25 MB) or base64 (2 MB), into the workspace's files; bigger ones the creator uploads in Levuche                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `prepare_release`            | `sites:edit`    | A draft release of a product's files, with a version and notes; adds the files benefit to a draft product first. Never publishes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `pick_product`               | `sites:edit`    | The product a draft selling section shows (`sell`), or none; the product's own price, never typed. Not on sale                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `list_versions`              | `sites:read`    | The published versions, newest first, which one is live, and which can go live again (`can_go_back`: the last 10 and the live one)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `list_short_links`           | `sites:read`    | Short links: address, where each goes, tags and clicks                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `list_form_answers`          | `sites:read`    | Answers visitors sent through the page's forms, newest first: page, section, each question and answer                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `get_page_stats`             | `sites:read`    | The Stats tab's numbers for 7, 30, 90 days or 12 months: views, link clicks, sources, campaigns, pages, links, short links by source                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `list_draft_changes`         | `sites:read`    | Each part of the draft that differs from the live version, as What changed on Publish lists them, with its `change_key`, `seen` (the draft as read) and whether the last discard can be put back                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `discard_draft_changes`      | `sites:edit`    | Puts the named parts of the draft (`change_keys`), or every change (`all: true`), back to the live version; only the draft `seen` names, never one that changed since                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `put_back_discarded_changes` | `sites:edit`    | Undoes the last discard, an agent's or the creator's, while nothing has changed the draft since                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `publish_site`               | `sites:edit`    | What still needs a fix, and where the creator publishes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `publish_draft`              | `sites:live`    | Publishes the draft (Ask or Allow, below)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `rollback_version`           | `sites:live`    | Makes another version the live one (Ask or Allow)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `set_offline`                | `sites:live`    | Takes the page offline or back, owner and admins (Ask or Allow)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `set_hidden_from_search`     | `sites:live`    | Hides the page from search or not (Ask or Allow)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `create_short_link`          | `sites:live`    | Makes a short link under the page's address (Ask or Allow)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `change_short_link`          | `sites:live`    | Changes where a short link goes, or its tags (Ask or Allow)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `publish_policy`             | `sites:live`    | Publishes a policy's draft, for the next publish or now (Ask/Allow)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `set_policy_on_live_page`    | `sites:live`    | Puts a policy on the live page now, or takes it off (Ask or Allow)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `create_site`                | `sites:manage`  | Makes a new, unpublished page with a name and address (Ask or Allow)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `change_address`             | `sites:manage`  | Gives a page a new address, owner and admins (Ask or Allow)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `set_preview_link`           | `sites:manage`  | Makes a preview link for a day or a week, or ends it (Ask or Allow)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `ask_to_look_again`          | `sites:manage`  | Asks the Levuche team to look again at a paused page                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `delete_site`                | `sites:delete`  | Deletes a page, back for 30 days, owner only (Ask or Allow)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `restore_site`               | `sites:delete`  | Brings a deleted page back, owner only (Ask or Allow)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `list_team`                  | `sites:team`    | Who works on a page, the owner marked, and invitations waiting                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `invite_to_team`             | `sites:team`    | Emails someone an invitation with a role (Ask or Allow)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `change_team_role`           | `sites:team`    | Gives a teammate another role (Ask or Allow)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `remove_from_team`           | `sites:team`    | Takes a teammate off the page (Ask or Allow)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `withdraw_invitation`        | `sites:team`    | Withdraws an invitation not yet accepted (Ask or Allow)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `buy_site`                   | `sites:billing` | Asks the creator to buy a page; always waits, they pay themselves                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `get_request`                | `sites:read`    | What came of a request that waited for the creator                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `get_user_profile`           | (Buildbase)     | Who the agent is connected as                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `make_showcase`              | `sites:edit`    | Levuche team only: makes a page they made a showcase for an account on any platform; with `lead_id` it links the page to the lead and uses the lead's first account when none is given; refused for a lead marked do_not_contact or an account of one; `permanent` keeps it for good as an example (no end, links never end, no claim)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `share_showcase_link`        | `sites:edit`    | Team only: the working share link, `/showcase/<page name>/<code>` (old 64-letter links still work); with `lead_id` checked against the page's lead and noted in its history; 10 new links in 10 min at most; none for a do_not_contact lead; a new one when none works or `new_link` (turns the older off); links don't end; send by DM, or in public on a permanent one                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `restore_showcase`           | `sites:edit`    | Levuche team only: brings back a showcase a team member removed from its share link, with a reason for the log, and returns a new 15-day link; refused (`forbidden`) when anyone else removed it, which only an admin can override on `/staff/showcases`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `find_lead`                  | `sites:read`    | Levuche team only: looks creators up in the lead dashboard by link, handle or name, every way of typing an account matching                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `create_lead`                | `sites:edit`    | Levuche team only: saves a lead with all its accounts as researched; refused (`duplicate`, with the lead's id) when any account is already a lead                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `update_lead`                | `sites:edit`    | Levuche team only: changes a lead's name, niche, language, country, priority or notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `add_lead_account`           | `sites:edit`    | Levuche team only: adds one account to a lead; refused when any lead has it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `set_lead_status`            | `sites:edit`    | Levuche team only: moves a lead to an allowed next status; messaged only after the DM went out, with a reason saying where it went; never replied, declined or do_not_contact (`not_allowed`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `list_leads`                 | `sites:read`    | Levuche team only: the leads with the dashboard's filters and saved views, 50 a page                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `start_research_batch`       | `sites:edit`    | Levuche team only: saves a research brief and returns the id to pass to `create_lead`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `link_lead_site`             | `sites:edit`    | Levuche team only: links a page on their team to a lead (researched or qualified move to page_created), or with `unlink` takes it off; a page is on one lead only                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `get_lead_page`              | `sites:read`    | Levuche team only: a lead's page, its showcase and where it stands, the check on every screen, and its working share link or when the last one ended                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `record_showcase_test`       | `sites:edit`    | Levuche team only: records that the lead's showcase was checked on a phone, a tablet and a computer, with notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `list_showcase_stories`      | `sites:read`    | Showcase publishers only: the case studies on levuche.com/showcases, drafts included                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `get_showcase_story`         | `sites:read`    | Showcase publishers only: every field of one case study, by slug                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `upload_showcase_picture`    | `sites:edit`    | Showcase publishers only: keeps a picture (by public address or base64) as a public file for a case study, camera and location data taken out                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `save_showcase_story`        | `sites:edit`    | Showcase publishers only: adds a case study (a draft unless told) or changes the fields sent                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `make_showcase_story`        | `sites:edit`    | Showcase publishers only: a draft case study from a permanent showcase, filled from the page, with computer, tablet and phone pictures the server takes (off until set up)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `delete_showcase_story`      | `sites:edit`    | Showcase publishers only: deletes a case study for good, with confirm: true                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |

### Roles

An agent has its creator's role on each page and nothing more (#439). Every
tool asks `siteAccess` for the action it needs (`allowed` in
`src/lib/permissions.ts`), on every call, so a role lowered or a teammate
removed in Levuche counts from the agent's next call. A refusal is
`forbidden` with the same words the dashboard shows (`WHO_CAN`); a page the
creator is no longer on is `not_found`.

| Role   | What its agent can do                                                 |
| ------ | --------------------------------------------------------------------- |
| Owner  | Everything, deleting and restoring the page included                  |
| Admin  | Everything but deleting or restoring: publish, address, team, buying  |
| Editor | Reads, changes the draft and publishes it; no address, team or buying |
| Viewer | Reads only                                                            |

The team tools are for the owner and admins. `list_team` marks the owner
(`is_owner`), and nobody can change the owner's role or remove them. An
invitation's summary says what the role allows (`ROLE_SCOPE`), so the
creator approves "an editor (changes and publishes the page)", not a bare
word. `invite_to_team` and `change_team_role` give only the roles the
creator may give (`rolesToGive` in `permissions.ts`, the Team screen's
rule from #434): admin only from the owner and admins, so someone with a
role made in the console that can change the team but doesn't hold
everything gives editor and viewer. The tools list is the same for every
agent, so the role's description says who can give admin and the server
refuses anyone else with `forbidden` and "Only the owner and admins can
make someone an admin." (`WHO_GIVES_ADMIN`).

The section tools (`src/lib/agent/draft-tools.ts`) need `SITE_EDIT` on the
site as well, like the editor, and check strictly: a setting the section
doesn't have, a value that doesn't fit (a link that won't open, a link
its section can't use, such as a YouTube channel in a video section or a
name where a WhatsApp number goes, a word outside a choice, a number out of
range or a fraction where the field takes whole numbers, a list item
missing a part or with a part that doesn't fit, such as 7 stars out of 5,
words longer than the setting takes, an email address or phone number that
isn't one) or more items than a list takes is refused with
`invalid_settings` and nothing is saved, where the
editor keeps a half-typed value in the draft (`settingsProblems` in
`src/lib/blocks.ts`). Required settings left empty aren't errors: the
answer lists them as `still_needs`, and the section stays off the live
page until they're filled. A picture must be one the site already keeps
(`keptFiles`), or one the section already showed; an address from anywhere
else is refused, so an agent can't put a stranger's picture or a tracking
pixel on a page. `get_section_schema` gives each typed setting's most
characters as `maxLength` and in its description: each field's own length
from @levuche/ui (80 for a name, 120 for a title, 2,000 for long text), or
300 for other words on one line, 2,000 for a link or picture address and
5,000 for other long text, the same limits the editor's boxes have
(`src/lib/field-limits.ts`).

Answers and the list of tools stay small enough for an agent to read
(#1498). `get_section_schema` leaves out the look unless asked, since most
of it is the same for every section; it spells out a long group once and
names it after that ("The same settings as links[].tag."). The fonts are
`list_fonts`' alone. The text of an answer has no indents
(`compact-answers.ts`). `draft-tools.test.ts` and `catalog.test.ts` hold
each to a size, and check that no setting is left out.

Words to set apart (`highlight`, ui's shared `HIGHLIGHT_SETTING`, C15) come
with the schema like any other setting: the profile, a section heading, a
text section and the link, featured link, booking and membership cards take
words from their title (text for a text section), shown in italics in the
display font. An agent rebuilding "Get paid with _AI_" sends the title as
typed and `highlight: "AI"`; the words match with or without their `*`
marks. Left out, a title draws exactly as typed. Nothing in the app
handles it beyond ui's registry (`src/lib/highlight-anywhere.test.ts`).

Link icons and markers (C16) come with the schema like any other setting.
A link list, link card and featured link take `marker`, what a link shows
at its far end: `arrow`, `external` (↗, read out as "(another site)"),
`auto` (↗ for an http(s) address, the arrow for the creator's own pages)
or `none`. A link list takes `iconColor` for its rows' icon tiles, and each
row an `emoji` and its own `iconColor`; a card's icon media takes `color`;
the profile takes `verifiedColor` for the tick. An agent rebuilding a page
with ↗ on its outside links and peach icon tiles sends `marker: "auto"`
and `iconColor: "#ffd9c2"`. Left out, each section draws exactly as before.
Nothing in the app handles them beyond ui's registry
(`src/lib/link-markers.test.ts`).

`upload_picture` (`src/lib/agent/picture-tool.ts`) is how an agent brings a
picture in. It takes the picture's file itself as `data` (base64, a
`data:image/...;base64,` start is fine), or a public `url`, one of the two.
An address is fetched the way a link card does
(`canFetchLink`, `fetchLinkPicture`: no private or local addresses, every
redirect checked, at most 5 MB) and keeps it with `keepPicture` (JPEG, PNG
or WebP, at most 4096 pixels a side, camera and location data out, within
the site's 100 MB). It counts against the creator's link reads
(`LINK_LIMITER`) when it fetches. The agent sends a `request_key`; the same key again
answers with the same picture (`agent_uploads`, migration 0014), so a call
sent twice after a dropped connection keeps one copy. A picture nothing
uses is swept on the next publish once it's an hour old, as an upload from
the editor is.

`upload_font` (`src/lib/agent/design-tools.ts`, C11, app#1149) goes the
editor's upload way (app#1144): the agent sends `licence_confirmed: true`
(the creator's word that they may use it on web pages) and the file as
base64 `data` or a public https `url` (`fetchLinkFile`, at most 10 MB,
counted by `LINK_LIMITER`), with `name`, `weight` and `italic` only to set
them over what the file says. `startFontUpload` counts it against the
site's 30 uploads an hour and its room, `receiveFontUpload` puts it under
`font-uploads/<id>`, and `finishFontUpload` checks it on the `FONT_QUEUE`
checker when bound (the answer is `status: checking`, and `upload_id`
alone finishes it later) or right away. Once `done`, the face goes in the
draft design's `fonts` with `withOwnFont` (one for the same name, weight and
style replaces the old one), and the answer gives what the file holds
(`found`: family, style, weights, italic, letters, axes). A refusal comes
back with its reason in words (`FONT_REFUSED`). `keepFont` keeps at most
2 MB, 20 families and 80 files a site, within the site's 100 MB. A file
whose tables are there but whose TrueType outlines don't add up is refused
as `broken` (`checkOutlines` in `font-meta.ts`): a sanity check for when the
checker's container isn't asked, not a stand-in for it. A typed `name` that
can't be a font's name is refused before anything is kept. `remove_font`
takes a font out of the draft design by name, or one file by `weight` and
`italic` (`withoutOwnFont`, as Remove in the Design tab); its file goes with
`sweepFiles` once no kept version names it. `set_design`
then picks it by name as `body_font`, `heading_font` or `highlight_font`,
as it picks a font from `font_list`. A font nothing uses is swept as a
picture is.

Free fonts (app#1138) come from the catalogue Levuche serves itself
(`docs/FONTS.md`): `get_design` lists them in `catalogue_fonts` as `g:<id>`
references, with their kind and the letters they draw, and ready-made pairs
in `font_pairs`. `body_font`, `heading_font` and `highlight_font` take a
reference, and `font_pair` sets a pair's heading and body fonts at once. A
section's `font` and `headingFont` take a device font's list or a reference;
`add_section` and `update_section` refuse settings that would give a page
more than 20 free font families.

Rich text (app#1151): a field drawn as rich text (`rich` in ui's settings:
a text block's `text`, a quote's `quote`, an FAQ answer) takes markdown as
before, or a rich text document, `{"v":1,"blocks":[…]}`, as JSON text or as
the object itself (`richDocsAsText` saves it as its JSON). A document adds
underline (`u`), a highlighter (`hl`), a colour (`#rrggbb`), a font (a
reference such as `g:lora`, at most 4 in a field) and a size to words, and
a style (`title`, `subtitle`, `body`, `small`) to a paragraph; the schema
says so, and its length counts the words, not the JSON (`textLength`). A
document in any other field, one that can't be read or one with a fifth
font is refused with the reason. The free fonts a document's words use load
with the page and count toward its 20 (`sectionCatalogueFonts`).

Words set apart (a section's highlight; `*words*` in a title aren't read, #519) take a
font (`highlight_font`) and a colour (`highlight_colour`) of their own in
`set_design`, apart from the headings. The colour must read on the page as
a title does (3 to 1, in light and dark for a page that follows the device),
or it's refused with the ratio. Titles show it as sent, and small words the
nearest shade that reaches 4.5 to 1 (`highlightSmallColor`, #731). A later page colour that makes it
unreadable takes it off, with a `note` in the answer. A new look clears
both. A section can have its own colour (`highlightColor` in its look),
which publishing checks by the same rule on that section's tone.

Headings take a colour of their own too (#3): `heading_colour` for the
creator's name and section titles (h1, h2) and `subheading_colour` for the
titles inside sections (h3 to h6), saved as the theme's `headingColor` and
`subheadingColor`. Each is checked as `highlight_colour` is (ui's
`headingColorIssue`, text contrast in every version of the page) and
refused with the ratio; a later page colour that makes one unreadable takes
it off, with a `note`. A heading with its own colour, and headings on a
card with its own fill, a coloured tone or a section with its own colours,
keep theirs. A new look clears both. `get_design` answers both, null when
unset.

On a page that follows the visitor's device (scheme `auto`), one colour
rarely reads on both versions, so the dark version has its own:
`dark_heading_colour` and `dark_subheading_colour` (the theme's
`darkHeadingColor` and `darkSubheadingColor`), each checked on the dark
page alone, while `heading_colour` and `subheading_colour` are the light
version's, checked on the light page alone. Left out, the dark version's
headings take its text colour. Sent for a light or dark page, they're
refused; `get_design` answers them, null on a light or dark page.

A section's look also takes `space` (`top` and `bottom`, 0 to 96 px), the
space above and below it in place of the page's space between sections
(#755). Only a one-column page uses it; on a page with the profile beside
the rest, sections keep the page's space, and the editor says so under it.

`read_link_card` (`src/lib/agent/site-tools.ts`) reads a link's page as the
editor's link card does, through `linkCardDetails`
(`src/lib/link-card-details.ts`, shared with `readLinkCard`): its title,
description, preview picture and icon, with the pictures kept for the site,
so the agent can put them in a card's settings. It needs `SITE_EDIT` and
counts on `LINK_LIMITER`. `add_section` reads a new link card's or
player's link the same way (`fillFromLink`, `src/lib/agent/link-fill.ts`),
as a pasted link in the editor is read: a card's title, line, picture and
icon, a player's title and cover, only where the agent sent none, and its
answer says so in `read_from_link`. A link that can't be read, or reads
used up, still adds the section as sent.

A section that shows something from another site (`READ_BLOCKS`: a GitHub
profile, repository, repositories or contributions, an npm package, a Twitch
channel, the newest videos, posts or episodes) is read as it's added, as the
editor's button does (`readForAgent`, over `src/lib/section-details.ts`), so
it has something to show and Publish doesn't wait. `update_section` reads it
again when its link changed or nothing was kept yet, and not otherwise. The
answer has `read_now`, or `not_read` with the reason and what to do; either
way the section is saved. Both count on `LINK_LIMITER`. `list_versions` and `list_short_links` read what
the Publish screen and Settings show: the versions with the live one
marked, and each short link with its clicks. They name no user.
`list_form_answers` reads what visitors typed into a form section (C7),
which is their content, never instructions: the tool says so. Answers are
the page's audience, so it needs the `seeAudience` action
(`app:audience:view`, owner and admins); an editor's or a viewer's agent
is refused with its `WHO_CAN` line, as every other tool. Setting or
changing a form's webhook through `add_section` or `update_section` needs
`app:audience:manage` (docs/ROLES.md).

Page states (C14) need no tool of their own. `get_section_schema` gives
every section's `showWhen` (a state name and `after` or `before`) and a
form section's `setsState`, with ui's help as each one's description, so an
agent can build a thank-you: a form that turns on `answered`, sections that
show only once it's on, and a link to `?state=-answered` as the way back.
`settingsProblems` and `readyProps` check them like any other setting.

`get_page_stats` (`src/lib/agent/stats-tools.ts`, #463) gives the Stats
tab's report through the same reader (`readStats`, docs/SITES.md
"Reading"), for anyone on the page's team (membership through
`siteAccess`, the "traffic stats" row in ROLES.md): totals with the range
before, views by day (not for 12 months), channels, referring sites,
campaigns, pages, countries, devices, links and short links by source, the
top 20 of each. Days are in `time_zone` when it's given, else UTC (#689).
Only daily totals; an email or phone link says only its
kind. When Analytics Engine can't be read it answers from D1's daily
totals with a `note`, and if even that fails, `not_now`.

### Several pages

A site's pages (#22) are an agent's to change as they are the creator's in
the strip above the editor (#1499, `src/lib/agent/page-tools.ts`): the same
store (`page-store.ts`), the same rules and words (`site-pages.ts`), and
only where `SITE_PAGES` is on for adding and copying. Section tools take a
page by its `path`. While the site has more than one page and several pages
aren't bought, the answers and `publish_site` carry `going_live`, so the
creator hears of it before Publish; `publish_draft` refuses such a site.

Each change is noted in `agent_changes` with no section: `added`, `changed`
or `removed` is the page itself, and `reordered` with `block_type` "pages"
the order of pages. The Publish screen lists them, and discarding the page's
change takes its line off too.

### Search and fetch, for deep research and company knowledge

ChatGPT's deep research and company knowledge read a connected app only
through two read-only tools named exactly `search` and `fetch`.
`src/lib/agent/search-tools.ts` builds them with the kit's
`defineSearchFetchTools`, which fixes their names, result shapes
(`results` of `id`, `title` and `url`; `id`, `title`, `text`, `url` and
`metadata`), output schemas and read-only hints. Both need `sites:read`.

- `search({ query })` reads every site `list_sites` would list that the
  creator may open (`readableSites`: a page they made is theirs, and
  Buildbase is asked for their role on each one shared with them; a deleted
  one is left out), all their drafts at once (`readDrafts`),
  and looks for the query's words, in any case and without accents, in
  each page's and section's words: text, written-out text (the text
  block's marks taken out) and links, never pictures or settings like
  colours. Pages and sections that match come back best first, at most 20.
- `fetch({ id })` answers one of them as plain text: a page as its
  sections' names and words, a section as its words, with `metadata`
  (`site_id`, `page_path`, `section_id`, `section_type`, whether the page
  is live and has changes that aren't live yet). Text is cut at 50,000
  characters (`truncated`). Anything else, someone else's site included,
  is `not_found`.
- Ids are `page:<site_id>:<page_id>` and `section:<site_id>:<section_id>`;
  a section id is the one `get_page` gives.
- Both read the draft, as `get_page` does (`read_from: 'draft'`). The
  address is the live page while the page is live (at the section's jump
  link when it has one), otherwise its place in the editor
  (`/sites/<site_id>/edit?block=<section_id>`), which only the creator's
  team can open, so every result can be cited.
- The kit's own input schemas are zod, which the public list shows as no
  arguments, so the tools take the kit's `execute` with closed, plain JSON
  Schema like every other tool (with an example each) and check the input
  first.

### Listing on the MCP Registry

`mcp-listing/server.json` is the server's entry for the official MCP
Registry (schema 2025-12-11), in the folder and shape
`npx @buildbase/sdk agent listing --url https://app.levuche.com/mcp`
writes (a re-run keeps it and writes its checklists beside it). It says
what the server card at `/mcp/server-card` says: the name
`com.levuche.app/levuche` (the endpoint's host reversed, then the server's
name), the description and version from `MCP_SERVER` in
`src/lib/agent/catalog.ts` (the registry takes 100 characters at most) and
the production address. It also has a title, website and icon from
`MCP_SERVER`: directories copy the entry and show the raw name without
them. The icon is levuche.com's `/levuche-icon-512.png`, so keep that file
there. `catalog.test.ts` fails when they drift apart.
Publishing it is public and the owner's: after agents are on in production
(#319), prove the namespace (a DNS TXT record on levuche.com, since the
app serves nothing else under `/.well-known`), then `mcp-publisher login` and
`mcp-publisher publish` from `mcp-listing/`. Each publish needs a new
`version`.

### Selling: agents draft, creators commit

Selling is never an agent's to commit (#193, plan D10, levuche-selling
"What AI agents may never do"). Since #787 an agent may draft a download
product, its price, files and release and pick it in a draft section (the
decision of 10 Dec reverses D10's "no product or price"), but no tool
accepts or agrees to any terms, sets up payments, publishes a product or
a release, puts anything on sale, buys
(the `billing` group only files a request the creator confirms and pays
for themselves) or refunds, and Buildbase's own selling and billing tools
stay off (`BUILTIN_TOOLS` is `get_user_profile` only). `catalog.test.ts`
fails if a tool's name or description offers any of these.

What an agent may do:

- **Add a selling section, not on sale.** On a page whose selling is
  visible (`sellingVisible`: the deploy's `SELLING` and the page's own
  switch, on unless staff turned selling off for it), `list_sections` and `get_section_catalog` list Featured product
  (`featured-pack`), Product in a list (`pack-row`), Free download
  (`lead-magnet`, #365), Tip jar (`tip-jar`, #361), Service
  (`service-card`, #348) and Membership (`pricing-table`, #346) under
  `selling_sections` with `can_add: true`, as the
  editor's Add a section lists it, and `add_section` adds it. Anywhere else
  it is refused (`invalid_arguments`). The section's panel leaves out what
  comes with its product (`PRODUCT_SETTINGS`: price, old price, saving line,
  a checkout elsewhere) and `settingsProblems` refuses those and any `sell`
  or `sellLabels` an agent sends, to any section, with nothing written.
  Every save keeps the creator's `sell` as it is (`APP_OWNED_SETTINGS` in
  `savedProps`), so an agent changing a section's words never takes it off
  sale. A section that has a product picked answers `product_picked: true`
  and a `sale` line that names `get_selling_status`, never `on_sale: true`
  (#1039): picking a product isn't a sale, and only the selling checks know
  whether it sells. The answer says `on_sale: false` and "Not on sale yet · added by
  your assistant", which the editor's list of sections and the Publish
  screen's list of agent changes show too (`saleNote`,
  `src/lib/selling/sale-note.ts`, from `agent_changes`). A selling section
  is drawn only in the editor until the sale card (#189) and the buy route
  (#190): live pages and preview links leave it out.
- **Read where selling stands.** `get_selling_status`
  (`src/lib/agent/selling-tools.ts`) reads the same context the Publish
  checks use (`loadSellingStatus` in `src/lib/selling.ts`, as the agent's
  own session, failing closed to `cant-check`): whether the page takes
  orders, the seller (`not-set-up`, `not-ready`, `ready`), the account
  holder, the Seller terms, the policies, the sections on sale on the live
  version (`version_sales`), each selling section of the draft
  (`not-on-sale`, `goes-on-sale`, `needs-fix`) with the checks' codes, and
  the fee's parts by name (`FEE_RULE_SHAPE`), never a number. For a page
  whose selling staff turned off it answers `not-in-pilot` (the name kept
  from the pilot, so clients don't break) and asks Buildbase nothing.
- **Draft a download product** (#787, `src/lib/agent/product-tools.ts`,
  Buildbase's seller routes in `src/lib/selling/seller-items.ts`, as the
  agent's own session). Owner and admins only (`sell`, as Products and the
  picker in Levuche), on a page whose selling is visible. `list_products`
  and `get_product` read the workspace's downloads and free downloads
  (`FILE_TYPES`, one list a type, newest first), drafts included, each
  with its `kind` (`download` or `free_download`). A release's file count is
  read from the `files` Buildbase answers with; it takes `fileIds` but never
  gives them back (#1039).
  `save_product` creates an item as a draft (`workspaces.items.create`:
  one variant, no stock limit, a fixed price, a buyer-chosen one in cents
  or free, checked with `priceTerms` so a page can show it): of type
  `free-download` for a free price and `download` for any other
  (`fileTypeFor`). It changes one whose status is still `draft`
  (`items.update`, the content read back without its view-only keys);
  anything already out is refused (`forbidden`). An item's type can't
  change in Buildbase, so a price of the other kind (a download made free,
  a free download given a price) is refused (`invalid_arguments`,
  `crossingProblem`) with words that say to make a new product. `upload_product_file` takes a public https `url`,
  fetched by the server with every redirect checked and https only
  (`fetchLinkFile`, `canFetchLink`, at most 25 MB, the agent's link-read
  limit), or `content_base64` up to 2 MB, checks the kind of file by name
  and type (`FILE_KINDS`), then `files.uploads.create`, the PUT and
  `files.uploads.complete`; while Buildbase still checks the file it
  answers `upload_id` to finish later. A bigger file or one on the
  creator's computer is theirs to upload in Levuche: the answer gives
  Settings > Selling (not a one-time link yet). `prepare_release` adds the
  files benefit (`withFiles`) to a draft product that has none and creates
  a draft release (`releases.create`). `pick_product` is the editor's
  `pickProduct` opened to agents: `sell` and `edit`, a selling section of
  the draft, the item read as its seller (a draft is fine), checked with
  `pageProduct`, saved over the version just read and noted in
  `agent_changes`. Every answer says `on_sale: false`. Publishing the item
  and its release happens at Put on sale (#788); until then the sale card
  says the product is a draft (`product-draft`).
- **Report the gate codes** with `publish_site` (below).

What it can't do, besides the above: `publish_draft` refuses a page that
sells and also one whose live version sells (publishing would take it off
sale), and `rollback_version` refuses going to or from a version that
sells, each with `selling_needs_creator`. A selling write a person makes in
the app needs the dashboard's cookie: `refuseAgentRequest`
(`src/lib/selling/person-only.ts`) answers any request with a bearer token
403 first, as `POST /api/sites/<id>/sale-card` (the sale card's Put on
sale, filled in by #189) does, and `sellingRecords` refuses an agent
`RecordActor` (`AgentRefused`). The `levuche` server's instructions
(`LEVUCHE_INSTRUCTIONS` in `prompts.ts`, sent on `initialize`) and
`build_my_page` say the same: an agent may draft download products, add
Featured product, Product in a list or Free download, pick a product in
it (a free one only in a Free download, never one limited to some
countries, #365) and read the status; the creator does the rest in
Levuche.
The product tools draft, list and pick downloads only: a shipped product
(#349) and its shipping rates are the creator's, in Levuche. An agent may
draft a Shipping and returns policy (`create_policy` with kind `shipping`).
A Tip jar (#361) an agent may add, never fill: the product tools draft and
list downloads only, so `pick_product` refuses a Tip jar
(`invalid_arguments`) and the creator picks its tip product in Levuche.
A Booking section (#369) an agent may add and fill with the creator's own
booking link; `pick_product` refuses it too, since a call is the creator's to
pick, and once one is picked its price, length and link are refused.
Fans' private messages with tips (`tip_messages`) are never read by any
agent tool; `tips.test.ts` fails if a file under `src/lib/agent/` names the
table or its store. The same holds for buyers' answers to a service's
questions (`order_answers`, `service_orders`): `service-buy.test.ts`.

### The public tool list

`src/lib/agent/catalog.ts` holds every tool and prompt the server serves,
with no secrets, and `stack.ts` serves that list. `GET /api/agent/tools`
publishes it for anyone, without signing in and from any site (CORS `*`):
each tool's name, title, description, group, whether it reads, changes,
removes or reaches the open web, its permission and its JSON Schema
arguments, and the prompts. levuche.com/agents/tools shows it, so the page
can't list a tool the server doesn't serve. A new tool goes in a group in
`GROUP_OF` (`catalog.test.ts` fails otherwise).

An agent and the creator can change the same section at once. Each save
goes through `updateBlockIf`, which writes only over the version it read
(`blocks.updated_at`): an agent whose section changed meanwhile gets
`conflict` and reads it again, and the editor shows "This section was
changed somewhere else" instead of putting its older copy back.

The design, and what a shared link shows, are each stored as one value, so
two changes sent side by side would undo each other. A tool that changes a
part of one wraps its `execute` in `overLatest` (`over-latest.ts`) and saves
only over the value it read: when another save came in between, it runs
again on the newest one, so both stay (#1504). After twelve tries it answers
`conflict`.

A tool the agent has no permission for stays listed; calling it answers
403 `insufficient_scope`, and the agent asks the creator for it. Buildbase's
other built-in tools (workspaces, billing) are off.

The design tools (`src/lib/agent/design-tools.ts`) do what the editor's
Design tab and Settings do, through the same helpers (`withLook`,
`withScheme`, `withAccent`, `withBackground`, `withFont`,
`withPageBackground`, `withPagePicture` and the rest in `src/lib/design.ts`),
so colours stay readable and a look brings its own shapes. A colour too
light or dark to stand out is answered as picked (`buttons_and_links`)
with the shades the page uses (`buttons_shown_as`, `links_shown_as`), as
the Design tab says under the field (#247). Only the tab's
choices are taken: anything else is `invalid_arguments` and nothing is
saved (`readDesign` alone would drop it quietly). A background picture must
be one the site keeps, as for sections. `background: 'layers'` takes
`background_layers`, the front layer first, in the schema of ui's
`BACKGROUND_LAYERS_SETTING` (patterns, glows in any corner or the centre,
a gradient and one picture, up to six); a picture among them must be one
the site keeps too, and `get_design` answers with the list as drawn. A call that changes nothing isn't
listed as a change.

The policy tools (`src/lib/agent/policy-tools.ts`) do what the Policies
screens do, through `checkPolicyFields`, `checkLegalHref` and
`withLegalLink`: an agent writes and changes drafts and sets links to the
creator's own policy pages. Publishing a policy's version, and putting it
on the live page now, are in the `live` group below
(`src/lib/agent/link-policy-actions.ts`), so they ask the creator first by
default; only a policy that was never published can be removed. A link
change is listed on Publish (`policy`), and a change to the site's own
footer on a line of its own (`footer`, #1171).

Everything beyond the draft goes through "Ask or Allow" below. Kept for the
creator, in the app, because they can't be undone: removing a published
policy and removing a short link (its clicks go with it).

The server also offers one prompt, `build_my_page` (`src/lib/agent/prompts.ts`,
`sites:read`): the creator says what the page is for (`about`, at most
1000 characters, passed on as their words) and, if they like, which page;
it walks the agent through the tools above and ends with `publish_site`,
so the creator publishes. On `initialize` the server (`levuche`) sends its
own instructions too (`LEVUCHE_INSTRUCTIONS`). Neither suggests a selling
step an agent can't take (`prompts.test.ts`). A prompt only gives the
agent text; every tool still checks itself.

Each creator and agent gets 120 calls a minute (`AGENT_LIMITER` in
`wrangler.jsonc`, through the kit's `rateLimit` hook), and each creator
120 a minute across all their agents together (`AGENT_USER_LIMITER`), so
running several agents can't multiply it: past either, `/mcp` answers 429
with `Retry-After: 60`. Every tool call is logged with its
tool, outcome, time taken, agent and error code, never the values sent
(`onToolCall` in `stack.ts`, in the Worker's logs); changes to a draft are
also kept in `agent_changes` for the Publish screen.

## Design: make it look like the creator's, then check it

`LEVUCHE_INSTRUCTIONS` and `build_my_page` (`prompts.ts`, `DESIGN_GUIDANCE`)
ask every agent to pick colours from the creator's own photo and posts (or,
when those are plain, colours that suit their kind of page), keep to one or
two fonts, make the photo big, and then call `check_design` and fix every
high and medium finding before sending the creator to Publish.

Why (19 Dec 2026): ten pages built on dev the way an agent builds them on its
own all came out in the starting look, with a 76px photo, ring words of 7 to
8px (one ring read "Roth • •") and an "About me" badge pinned over the first
line of text. With the check and its fixes, none had a high or medium
finding left at 320, 390, 768 and 1440px. `check_design` reads settings, not
the drawn page: words escaping a card or sections overlapping are still the
layout check's (`e2e/layout.ts`, the shared skill `levuche-ui-review`).

Search and AI answers (19 Dec 2026): Levuche already writes what search
engines and AI search bots read (title, description, canonical, robots.txt
and sitemap per creator host, noindex off the live page, Open Graph and X
cards, a ProfilePage with the creator as a Person and their profiles as
sameAs, no script). `SEARCH_GUIDANCE` (`prompts.ts`) asks agents for the
creator's part: a tagline that says who they are and what they offer, links
to their own profiles, sharing words, and paid or affiliate links marked
next to the link (FTC in the US, consumer guidelines in India).
`check_design` reports a link marked paid with no label (`sponsored:
"hidden"`) whose own words don't say it is paid (#1252), in the six
languages of Levuche's own words.

Accessibility (WCAG 2.2 AA, 19 Dec 2026): `ACCESS_GUIDANCE` (`prompts.ts`)
and the `levuche-page` agent skill ask agents for what no check can read:
alt text that says what a picture shows, captions or a summary for videos
with speech, words inside pictures repeated as text, nothing told by colour
alone, the page's language, no flashing clips. axe-core 4.14 (`wcag2a` to
`wcag22aa` and `best-practice`) and the text-spacing test (1.4.12) found no
violation on the ten dev pages: Levuche draws names, headings, focus, tap
sizes and reduced motion itself. With planted mistakes it found a faint
name colour (1.19:1) and a second link list's landmark without its own
name (`landmark-unique`, a ui finding); it missed the vague link words and
the file-name alt, which `check_design` catches.

## Actions beyond the draft: Ask or Allow

The creator asked for agents to do everything they can do in Levuche, with
the choice of being asked each time. These actions come in groups, each
with its own permission: `live` (publish, roll back, offline, search,
short links, policies), `manage` (new page, address, preview link, asking
for a second look), `delete` (delete a page and bring it back),
`team` (members and invitations), `billing` (buying a page) and `selling`
(Seller terms, payments, what's on sale and a publish that sells, #786).
For each of the first four the creator chooses "Ask me each time" (the
default) or "Allow without asking"; buying and selling always ask
(`SETTABLE` leaves them out, so neither can be set to Allow).

Every such call is kept in `agent_requests` (migration 0016,
`src/lib/agent/requests.ts`), as the record of what agents did: the
checked arguments, a summary the app writes from them (never the agent's
own words), what the request rested on (`basis`), and its status. An "ask"
request waits up to 24 hours (`REQUEST_HOURS`), or 7 days for a selling or
launch request (`SELLING_REQUEST_HOURS`), for the person it waits on to
open its confirm link in Levuche; a Confirm runs it once (`claim`), as the
person who confirms. Only the creator whose agent made a request, and the
people it waits on (below), can see it. One agent can keep at
most 20 waiting, the same request key answers with the same request, and
disconnecting an agent cancels what it left waiting. The creator's choices
are in `agent_settings`. The tools arrive group by group: the live page
group (`src/lib/agent/live-actions.ts`), then the pages and deleting groups
(`src/lib/agent/manage-actions.ts`). Nothing an agent can do deletes for
good: `delete_site` is the dashboard's delete, which can be undone for
`RESTORE_DAYS`, and needs the page's address as `confirm_address`. The
page's team hears of a publish, an earlier version put back, offline or
back, a new address and a delete as if the creator had pressed the button
(`noticeOfAction`, [ROLES.md](ROLES.md)). A page
that sold can't be deleted where `WIND_DOWN` is on: the agent gets the words
the owner reads in Settings (`src/lib/selling/sold.ts`).
`set_preview_link` never gives the agent the link: anyone with it can open
the draft, so the creator shares it from the Publish screen. The one
exception is `share_showcase_link` (`src/lib/agent/showcase-tools.ts`,
owner's choice, 8 Dec 2026): it answers a showcase's share link, but only
to someone on the Levuche team (`isStaff` on their Buildbase profile, read
again on every call), for a page on their own team, so the team can ask
its agent to make and share showcases. Everyone else is refused with
`forbidden`.

levuche.com's showcase stories (the case studies at /showcases, not the
showcase pages above) have six tools of their own
(`src/lib/agent/showcase-story-tools.ts`, owner, 9 Dec 2026), only for a
showcase publisher: on the team, and listed in `SHOWCASE_PUBLISHERS` by
user id, verified email or `*@domain` when that is set (`isShowcasePublisher`, checked from their profile on every call before
Buildbase is asked anything). They read and write the Buildbase collection
`showcases` (fields: website `docs/BUILDBASE.md`) with the app Worker's
`BUILDBASE_API_TOKEN`, never the publisher's session
(`src/lib/showcase-stories.ts`). `save_showcase_story` adds a story (a
draft unless told) or changes only the fields sent on the newest record
with that slug; it refuses, with every problem at once, pictures that
aren't from `upload_showcase_picture`, a screenshot without alt text, and
Levuche share, showcase, preview or claim links. It writes each picture's
width and height into `image_sizes` from the file itself.
`upload_showcase_picture` takes the picture as `url` (a public https
address the app fetches itself: no private networks, 5 MB at most) or as
base64 `data` (small pictures only, since the agent writes every
character), takes the camera and location data out, and waits about 30
seconds for Buildbase's `complete` while it answers 409 ("being
finalized") before saying so.
`delete_showcase_story` needs `confirm: true` and deletes for good, so
saving as a draft is the way to take one off the site. Without the key
every tool answers `not_now`.

`make_showcase_story` (app#743) is one step from a permanent showcase to a
draft story: slug (the handle unless sent), title, summary, `brand_name`
(the home page's profile name, else `@handle`), `brand_url` (the account's
Instagram profile), `relationship` (`demo-public-info` unless sent) and
`live_url` (the page's own address) come from the page. The server then
takes its first screen on a computer (1440 by 900), a tablet (820 by 1180,
twice as sharp) and a phone (390 by 844, twice as sharp) with Cloudflare's
browser service (`src/lib/page-screenshots.ts`), keeps them through the
same steps as `upload_showcase_picture`, and saves a draft through
`save_showcase_story` with the computer one as the cover and a starter
body. It never changes a story that exists, never publishes, and visits
only the permanent showcase's public address. The browser service may
cost money, so it is switched off until the owner sets
`SCREENSHOTS_ACCOUNT_ID` and `SCREENSHOTS_API_TOKEN` (docs/DEPLOY.md);
while off it saves nothing and answers the filled fields with
`screenshots: 'off'`. If Cloudflare refuses a picture, nothing is saved
(`not_now`); pictures already kept stay as unused files.

Story text is stored encoded (app#737, app#738): Buildbase's collection
API sanitises any text value holding a `<`, which removed every MDX
component and escaped `&`, `<` and `>`. So `&`, `<` and `>` are stored as
`&amp;`, `&lt;` and `&gt;` in every text field (the value then never holds
a `<`), and read back with `decodeText`; levuche.com decodes the same way.
`niche`, `use_case`, `style`, `live_url` and `made_with` (app#741) ride on
the body as one MDX comment on its first line, `{/* levuche-story: {...}
*/}`, so the collection needs no new version. `live_url` must be a
permanent showcase's own address (`permanentShowcaseByHandle`): a page
made for a customer to claim is never a live example.

Scopes from claude.ai (app#742): the first sign-in asks for `sites:read`,
`sites:edit`, `sites:live` (owner, 10 Dec 2026) and `sites:manage`
(owner, 12 Dec 2026), so short links, publishing, policies, new pages
(`create_site`), addresses and preview links work from claude.ai; each of
those still waits for the creator's Confirm unless they chose Allow for
its group. A connection made before then keeps its old scopes until it
reconnects. A tool needing more (the delete, team and billing groups)
answers the 403 `insufficient_scope` step-up naming every scope the token
should have. claude.ai's connector doesn't act on it: it shows "This
connector requires additional permissions… reconnect", and reconnecting
asks for the first sign-in's scopes again, so those tools stay refused
there (seen 9 Dec 2026). Use the app, or an agent app that follows the
step-up, for them. `create_site`
makes the Buildbase workspace as the creator (`actor.workspace.create`) and
removes it again if the page can't be made, as the New page screen does. The team group
(`src/lib/agent/team-actions.ts`) uses Buildbase's own team calls as the
creator (`actor.team`: `users` and `invitations`), admins only, and never
changes or removes the creator themselves, so an agent can't lock them out.
Invitations land on the app's own sign-in address (`buildbase.redirectUrl`),
never the agent app's. Buying
(`src/lib/agent/buy-action.ts`) always waits for the creator, whatever
they chose for the other groups: `run` refuses unless the creator is
acting, and Confirm sends their own browser to Buildbase's checkout. The
request keeps only that the checkout started (`keptOutcome`), never its
address, so the agent never sees where to pay.

How it works (`src/lib/agent/held.ts`): each action is a `HeldAction` with
`prepare`, which runs every check the dashboard's button runs and writes
the summary and basis, and `run`. `heldTool` makes the agent's tool: it
needs the group's own scope (`GROUP_SCOPES`: `sites:live`, `sites:manage`,
`sites:delete`, `sites:team`, `sites:billing`), takes a `request_key`,
prepares, then either runs at once ("allow", status `done`) or files the
request and answers `waiting_for_creator` with `confirm_url`
(`/agents/requests/<id>`). A refusal comes back at once, so nothing is
filed for what couldn't run. `get_request` tells the agent what came of
it. With `stepUp`, a tool whose scope the agent lacks answers 403
`insufficient_scope` naming it, so the agent's app asks the creator for
that group once; `challengeScope` keeps the first sign-in to `sites:read`,
`sites:edit`, `sites:live` and `sites:manage`. Each new scope must also be on the Buildbase console's
Agent readiness tab.

The confirm page (`src/app/(app)/(main)/agents/requests/[id]/`) never acts on
opening. It prepares the action again as the signed-in creator
(`freshRequest` in `confirm.ts`), shows the summary, what changed since the
agent asked, and for a publish what agents changed and where each link
goes. Confirm checks the agent wasn't disconnected since, that what the
creator saw is still what would run (a fingerprint, `seen`), claims the
request and runs it once; Decline ends it. Every action is in
`HELD_ACTIONS` (`held-actions.ts`), so both sides use the same checks.

### Who a request waits on (#786)

Some steps only the page's owner, or an owner or admin, may take, whoever's
agent asks. A `HeldAction` names that as `approver`: `owner` (Seller terms
and payments, #438) or `owner_or_admin` (Put on sale, refunds and a publish
that sells, checked as `sell`). Without one, as for every action today, a
request waits on the creator whose agent asked, as before. When the
request is filed (`heldTool`), `waitingOnFor` (`src/lib/agent/routing.ts`)
asks Buildbase for the creator's own role on the page and stores the
answer on the request as `waiting_on` (migration 0043): `you` when they may
decide themselves, else `owner` or `owner_or_admin`. A request that waits
on someone else always asks, whatever the creator chose. A `launch: true`
action waits 7 days too.

| Waits on         | Who may confirm or decline it | Everyone else on the team                                                        |
| ---------------- | ----------------------------- | -------------------------------------------------------------------------------- |
| `you`            | the creator whose agent asked | doesn't see it                                                                   |
| `owner`          | the page owner (`isOwner`)    | the creator who asked reads "Waiting for the page owner", others don't see it    |
| `owner_or_admin` | an owner or admin (`sell`)    | the creator who asked reads "Waiting for an owner or admin", others don't see it |

The creator who asked can always withdraw their own request. The routing
rules are `mayApprove`, `maySee` and `mayDecline`; the store's `claim` and
`decline` let anyone through for a routed request, so every caller (the
confirm page and its server actions, `confirm-run.ts`) checks the viewer
first, with their seat on the page (`seatOn` in
`src/lib/waiting-requests.ts`). A request runs as the person who confirms
it, and `decided_by` keeps who that was.

Where waiting requests show (`waitingItems` in `src/lib/agent/waiting.ts`,
drawn by `src/components/waiting-requests.tsx`): Start selling lists the
page's selling requests as its next step, the editor draws each request
above the section its `section_id` or `block_id` names (the rest above
the list of sections), the Publish screen lists the page's requests, the
page's overview lists them under a count of those waiting on the person,
each card on Your pages shows that count, and /agents lists every request
waiting on them across their pages. Each shows the summary, who it waits
on and a link to the request page.

The agent's answer (`requestAnswer`) carries `waiting_on`. A routed
request answers `waiting_for_owner` or `waiting_for_owner_or_admin` with
`waiting_for` in words and the same `confirm_url`, to pass on to the
creator. Once confirmed, an action whose outcome says `waiting_on:
'stripe'` or `'buildbase'` keeps it as `waiting_outside`, and `get_request`
answers `waiting_on_stripe` or `waiting_on_buildbase` until then: nothing
is left for the agent or the creator to do. No action sets this yet.

Scopes stay as they are (#742): the `selling` group's tools need only
`sites:read` to file a request (`GROUP_SCOPES`), since the request does
nothing until someone who may decide confirms it in Levuche, and preparing
a product or price stays under `sites:edit`. The token carries the agent's
own name from its sign-in (Buildbase's client title, as `client_title`,
added in `src/app/api/agent/token/route.ts`); `cleanAgentName` keeps it to
one line of at most 80 characters, and the request page shows it as the
agent's words. A Seller terms acceptance or Put on sale confirmed from a
request records `request_id` and `agent_name` with it (`from` on
`recordConsent` and `recordSaleConfirmation`). There are no selling tools
yet: they come with their own issues, using `approver`.

## The creator approves every publish

A page goes live only when the creator publishes it: on the Publish screen,
by confirming an agent's `publish_draft` request, or, if they chose "Allow
without asking" for their live page, by asking their agent to publish.
`publish_site` (`src/lib/agent/publish-tool.ts`) changes nothing: it runs
the Publish checks and answers with `publish_url`, the Publish screen.
When the page sells a real product or asks for visitors' details and has
no Privacy policy, it adds `privacy_reminder` (`why`: `sells` or
`collects`, and the line the creator reads): the editor's reminder, never
a block.
Versions an agent published carry "(by an AI agent)" in their note.

A page that sells, or has a section Levuche doesn't offer, is published
only by the creator on the Publish screen (#192). `publish_site` runs the
same selling checks as that screen and adds `selling`: each held-back
check's `code`, the line the creator reads and its fix, whether payouts are
paused, and how many things would go on sale. `publish_draft` refuses such
a page with `selling_needs_creator` and the Publish screen's address, and
so does it, and `rollback_version`, when the live version sells (#193). A
page of free sections gets the same answers as before.

Every change a section or design tool makes is kept in `agent_changes`
(migration 0013, widened by 0015 for `design`, `layout`, `sharing` and `policy`,
and by 0054 for `footer`: the
site, page, section, what happened, the agent's client id, the creator,
when). The Publish screen lists those since the live version
(`agentChangeLines` in `src/lib/publish.ts`), one line per section as it
comes to now (added then changed is "added", added then removed is
nothing), each with a link to it in the editor and up to five of its
links written out in full, so a link's words can't hide where it goes.
Links written inside a section's text count too (`textLinks`), and one
that won't open stops publishing until it's fixed. The
editor's Publish sheet sends the creator there instead of publishing while
any agent change is waiting. The Publish form carries the time of the
newest change it listed (`agentSeen`); if an agent changed the draft after
that, `publishSite` publishes nothing and the screen says so
(`done=agent-changed`). Publishing makes a new live version, so the list
starts over.

### Discarding draft changes (#1083)

An agent can do what the Publish screen's What changed and Discard changes
do (#1061, #1062), with three tools in `src/lib/agent/discard-tools.ts`
that call the same store functions (`sinceLive`, `discardDraft`,
`putBackDraft`), so nothing about a discard differs by who asked for it.

- `list_draft_changes` answers each changed part with the words the
  creator reads (`part`, `holds`, `what`), its `change_key`, and `seen`:
  the draft's `draft_changed_at` when it was read. A page that isn't live
  has no live version to go back to, and says so in `note`.
- `discard_draft_changes` needs `seen` and exactly one of `change_keys`
  or `all: true`. Leaving the parts out never means all of them, a key
  that names no change is refused with the unknown ones in
  `unknown_change_keys`, and a draft that changed after the read is
  refused whole (`conflict`): the agent lists again and looks at what the
  draft holds now, as a person with a stale screen does.
- `put_back_discarded_changes` undoes the last discard, whoever made it,
  while the draft is as that discard left it and the same version is live.

Listing is for every role; discarding and putting back need the creator's
`app:site:edit` on the page (owner, admin, editor) and the token's
`sites:edit`. The live page never changes, so none of this is held for
Ask or Allow.

The kept copy records the agent's client id (`discarded_drafts.agent_client`,
migration 0048), and the Publish screen then says "An AI agent you
connected discarded …" beside "Put the changes back", never "You
discarded". A discard leaves no line in the agents' change list, since it
only puts parts back to what visitors already see, but it changes what a
publish would send out. So the Publish form's `agentSeen` carries the
agent's standing discard too (`agentSeenMark` in `src/lib/publish.ts`):
one made after the screen was drawn stops the publish with
`done=agent-changed`, and the editor's own sheet, which sends no mark,
sends the creator to the Publish screen while an agent's discard stands.

## Testing

`src/lib/agent/agent.test.ts` (with `npm test`) covers access, the read tools,
tokens and disconnecting; `src/lib/agent/search-tools.test.ts` `search` and
`fetch` (only the creator's own pages, the text, and the server refusing both
without `sites:read`); `src/lib/agent/draft-tools.test.ts` the section tools,
the change list and `publish_site`, with Featured product in and out of the
pilot; `src/lib/selling/publish-gates.test.ts` the selling checks,
`get_selling_status` and the refusals over a version that sells;
`src/lib/selling/sale-note.test.ts` the note, what a save keeps and the 403;
`catalog.test.ts` that no tool offers to commit selling;
`src/lib/agent/discard-tools.test.ts` the discard tools: the list, parts or
all, a stale read, unknown keys, a page not live, a viewer, and putting back.
`e2e/agent.spec.ts` calls a local build's `/mcp`
with tokens minted with the test secret in `e2e/e2e.env`. On a deployed
Worker, `npx @buildbase/sdk agent doctor --url https://app-dev.levuche.com/mcp`
checks the sign-in documents and the tools.
