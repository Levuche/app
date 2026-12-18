# Levuche editor audit: executive summary

Audit date: 18 Dec 2026. Read-only: no application code was changed.

Repos at the audited commits:

| Repo     | Commit    | Branch | Package                                         |
| -------- | --------- | ------ | ----------------------------------------------- |
| `app`    | `2829ff9` | `dev`  | —                                               |
| `ui`     | `5cbb6ee` | `dev`  | `@levuche/ui` 0.28.0; the app pins `ui#v0.28.0` |
| `kit`    | `b861a61` | `dev`  | `@levuche/kit` 0.6.1                            |
| `design` | `87da233` | `main` | —                                               |

Paths are written `<repo>/<path>:<line>`.

The companion documents are:

| Document                                                             | What it covers                                                                    |
| -------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| [LEVUCHE_COMPONENT_INVENTORY.md](LEVUCHE_COMPONENT_INVENTORY.md)     | All 85 blocks, and what the editor offers and draws                               |
| [LEVUCHE_DESIGN_SYSTEM_AUDIT.md](LEVUCHE_DESIGN_SYSTEM_AUDIT.md)     | Tokens, CSS architecture, styling capabilities, custom CSS, motion, accessibility |
| [LEVUCHE_MARKETPLACE_READINESS.md](LEVUCHE_MARKETPLACE_READINESS.md) | Packs, templates, versioning, entitlements, licensing                             |
| [LEVUCHE_EDITOR_ROADMAP.md](LEVUCHE_EDITOR_ROADMAP.md)               | Prioritised gap analysis and phased roadmap                                       |

## How this was verified

| Check                                                                                                                                                                                                     | Result                                                                                                                                                                    |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ui`: `npm run typecheck`, which includes `settings-check` (registry ↔ component props)                                                                                                                   | **Passed** (exit 0)                                                                                                                                                       |
| `app`: `npm test` (node --test, all `src/**` and `sites/**` unit tests)                                                                                                                                   | **1,661 passed, 0 failed** (680 s)                                                                                                                                        |
| `app`: targeted suites run on their own: `no-script-sections` (3/3), `section-menu` + `example-start` (16/16), `serve` (65/65), `custom-style` (11/11), `files` (13/13), and 18 editor suites (166 tests) | **All passed**                                                                                                                                                            |
| ui's custom-CSS sanitiser (`scopedCustomStyle`), bundled and run on 25 crafted inputs                                                                                                                     | Results in the design-system audit, §5                                                                                                                                    |
| A showcase page the owner shared, rendered on app.levuche.com with Playwright: phone 390, desktop 1440, phone with no script                                                                              | Screenshots reviewed; findings below                                                                                                                                      |
| A sanitised "escape" style applied to a section of that page in a real browser                                                                                                                            | **Escape confirmed** (see Critical shortcomings, item 1)                                                                                                                  |
| ui Storybook and Playwright, and app e2e (Playwright)                                                                                                                                                     | **Not run.** They need the e2e build and a mock Buildbase, and ui's dev server timed out in this environment. Every claim that rests on e2e specs is marked _Unverified_. |
| GitHub issue state (#197, #340 and others)                                                                                                                                                                | **Not checked.** There was no API access, so issue numbers are cited as the docs and code reference them.                                                                 |

## Existing architecture

| Layer                                                      | Implementation                                                                                                                                                                    | Evidence                                                                                                |
| ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Product                                                    | Link-in-bio pages at `<handle>.levuche.page`. A $9 one-time add-on per page; paid section packs; selling (creators sell to visitors).                                             | `design/.claude/skills/levuche-map/SKILL.md`                                                            |
| App (editor, dashboard)                                    | Next.js 16.4.6 App Router, React 19.3.1, Tailwind v4, deployed to Cloudflare with OpenNext. Writes go through server actions.                                                     | `app/package.json:9-43`                                                                                 |
| Block library                                              | `@levuche/ui`: React components shipped as TypeScript source and installed from a git tag. A typed registry `BLOCKS` holds 85 blocks with settings schemas.                       | `ui/src/system/registry.ts:162-235, 310-7404`                                                           |
| Published pages                                            | A separate Worker (`app/sites`) renders the **same** `CreatorPage` and `pageBlocks` with `renderToStaticMarkup`. It sends **no script**, and the CSP is `default-src 'none'`.     | `app/sites/src/render.tsx:5-12,555`; `app/sites/src/visitor.ts:64-103`                                  |
| Data                                                       | Cloudflare D1. A draft is stored as rows: `blocks(id,type,props JSON)` plus per-screen `layouts`. Publishing snapshots the whole site as JSON into `versions`. Pictures go to R2. | `app/migrations/0001_sites_pages_versions.sql:42-95`; `app/src/lib/db.ts:180-245,1171-1260`             |
| Theme engine                                               | `--site-*` CSS variables set inline by `<CreatorTheme>`. Per-block choices become `data-*` attributes that swap those variables, with no class churn.                             | `ui/src/system/theme.tsx:666-690`; `ui/src/system/look.ts:330-460`; `ui/src/tokens.css`                 |
| Auth, billing, workspaces                                  | Buildbase SDK (with Stripe).                                                                                                                                                      | `app/package.json:33`; `levuche-sign-in-billing` skill                                                  |
| Third-party libraries for DnD, animation, icons, rich text | **None.** Reorder uses native HTML5 drag, the grid uses pointer events, motion is CSS, icons are inline SVG, and rich text uses ui's own parser.                                  | `ui/src/system/block-frame.tsx:302-353`; `app/src/app/(app)/sites/[workspaceId]/edit/arrange-board.tsx` |

## Overall maturity

**High for the size of the product.** This is not a prototype. It has:

- A schema-driven block registry, with a type-level check that settings match component props.
- A single renderer shared by the editor, the private preview and the live page.
- Optimistic-concurrency autosave.
- Per-screen bento grid arrangement with keyboard support.
- Contrast auto-fixing.
- A real CSS re-writer for creator CSS.
- A strict no-script CSP on live pages.
- Six-language block words.
- Extensive unit coverage: 1,661 app unit tests, all passing.

The main weaknesses are architectural: no versioning of saved content, and every deploy re-renders every live page. There are also editor-ergonomics gaps (undo/redo, previews). Missing basics are not the problem.

## Strongest existing capabilities

1. **One renderer, three surfaces.** The editor preview, `/draft/<token>` and levuche.page all draw `CreatorPage` + `pageBlocks`. The editor audit, the data audit, and my reading of `app/sites/src/render.tsx:8` all confirm this. So "looks right in the editor, broken when published" is mostly designed out. The known, intended exceptions are that players and maps show a cover on live pages, and forms post instead of sending from script.
2. **No-script safety.** `app/src/lib/no-script-sections.test.ts` renders every offered block, setting and choice with no script, and its `KNOWN` exception list is empty (`:199`). I ran it: 3/3 pass.
3. **Rich, coherent visual vocabulary** that is already present:
   - 6 looks × light/dark/auto, 8 tones, and glass/raised/outline cards.
   - Gradients, 7 background patterns, layered and video backgrounds, and wavy/zigzag edges.
   - Hover/tap sets, scroll-driven entrances, marquees, and a per-device bento grid with drag, resize and keyboard arranging.

   See LEVUCHE_DESIGN_SYSTEM_AUDIT.md §4.

4. **A schema-driven settings panel.** The panel is generated from ui's registry (`app/src/lib/blocks.ts:515`), with Content/Style/More tabs, conditional fields and typed controls. A new ui setting appears without app code.
5. **A templates system.** There are 235 example pages, 9 layouts and 22 themes in `ui/src/system/examples/`. `applyExample` can _replace_, apply only the _look_, or _add_ to an existing page (`app/src/app/(app)/sites/[workspaceId]/actions.ts:343-422`).
6. **Security posture well above the category norm:**
   - Uploads are checked by magic bytes and stripped of EXIF.
   - There is no SVG upload, and own icons are rebuilt from whitelisted shapes.
   - Links go through `isSafeHref`, and rich text is parsed to data, never HTML.
   - Files are served with `sandbox` and `nosniff`.

## Critical shortcomings

1. **Section custom CSS can escape its section.** _Confirmed in a browser._
   - **What the sanitiser accepts.** `scopedCustomStyle` accepts `& { position:absolute; inset:0; z-index:99999 }`, `transform:` on the section itself, `::after { content:"…" }`, and endless `!important` animations.
   - **Why containment fails.** The containment rule `[data-section-style]{position:relative;isolation:isolate}` sits in `@layer base` (`ui/src/tokens.css:221-225`). Unlayered creator CSS beats it.
   - **What I saw.** Applied to a section on the shared showcase page, the style covered the entire first screen (1440×900), including the profile header.
   - **Why it matters.** Together with injected `content:` text, one section can paint arbitrary text over a page on a `levuche.page` address, which is a phishing and moderation risk. The text is not in the DOM that moderation reads.
   - **Motion.** By the CSS cascade, a creator's endless animation should also beat the reduced-motion kill switch (`app/sites/src/site.css:24-29`). _Not browser-checked._
   - **Access.** No plan or role gate was found on custom CSS.
2. **Deploys silently change every live page.**
   - **Why.** Versions store data, not HTML. The Worker re-renders with the current build, and the cache key and ETag include `BUILD_ID` (`app/sites/src/serve.ts:1334,1472`).
   - **No version record.** There is no schema version, block version or ui version stored anywhere (`app/src/lib/db.ts:180-245`).
   - **Removed types vanish.** A block type removed from the offered list is silently dropped from live pages, because `readyProps` marks it missing (`app/src/lib/blocks.ts:1029-1031`).
   - **Rollback** means "old data + new renderer".
   - **Protection today.** Only convention ("rename labels only") and "old pages" specs protect content.
3. **No general undo/redo in the editor.**
   - What exists: single-step undo for a paste or removal (10 s), plus per-screen undo on the separate Arrange board, which is lost on Done.
   - Settings, design changes, reorders and on-canvas arranging can't be undone (`edit/page-editor.tsx:1378-1384`; `edit/arrange-board.tsx:200-275`).
   - Delete/Backspace on a focused section removes it with no confirmation (`ui/src/system/block-frame.tsx:263`).
4. **The default focus ring on live pages fails contrast on dark themes.** `:focus-visible { outline: 2px solid var(--lv-primary) }` (`app/sites/src/site.css:30-33`) resolves to Levuche navy, which measures about 1.45:1 on dark pages. WCAG 1.4.11 asks for at least 3:1.
5. **Words break mid-word on phones.** _Observed on the shared page at 390 px._ "Instagra|m" and "Busine|ss" split in the two-column item cards. The cause is the global `[data-block] { overflow-wrap: anywhere }` (`ui/src/tokens.css:2475-2486`). `anywhere` also lowers min-content width, so 2-up grids shrink to 158 px cells instead of keeping words whole.

## Main architectural risks

| Risk                                                                                    | Why it matters                                                                                                                                  | Evidence                                                                                                                                      |
| --------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| No content or schema versioning                                                         | Any breaking ui change reaches live pages, and selling "updates" to purchased items is impossible to reason about.                              | `app/src/lib/db.ts:180-245`; registry `BlockInfo` has no version field                                                                        |
| "Offered" and "renderable" are the same list                                            | Retiring a section from the menu deletes it from live pages.                                                                                    | `app/src/lib/blocks.ts:158-162,515-518,1029-1031`                                                                                             |
| `page-editor.tsx` is 2,981 lines with about 50 `useState`/`useRef` hooks and no reducer | It blocks undo/redo, a component marketplace UI, and testing. It has no unit test.                                                              | `app/src/app/(app)/sites/[workspaceId]/edit/page-editor.tsx`                                                                                  |
| Pack entitlements are not enforced at render or rollback                                | A refunded pack stays live, and rollback re-checks only the page add-on. Low impact today, because every placeable pack section is `KEPT_FREE`. | `app/src/lib/billing-events.ts:330`; `app/src/app/(app)/sites/[workspaceId]/publish/actions.ts:242-253`; `app/src/lib/section-menu.ts:96-122` |
| Published CSS is one prebuilt sheet from a hand-kept `@source` list                     | A block class not in a scanned file would be missing on live pages, and no test checks this.                                                    | `app/sites/src/site.css:7-18`; omits `order-view.tsx` and `seller-contact-lines.tsx`                                                          |
| Three breakpoint systems                                                                | A block can be "tablet" for the grid and "phone" for `hideOn` at the same width.                                                                | grid 42/56 rem container; item layouts 40/64 rem container; `hideOn` 48/64 rem viewport                                                       |
| Licence                                                                                 | All repos are PolyForm Noncommercial with no contributor agreement. Third-party commercial components need new legal work.                      | `*/LICENSE.md`, `app/CONTRIBUTING.md`                                                                                                         |

## Most valuable opportunities

1. **Offer what is already built.**
   - 16 core blocks exist in ui but are not offered. They include `pricing-table`, `service-card`, `course-card`, `event-card`, `action-card`, `lead-magnet` and `tip-jar`.
   - Some ui look settings are not exposed in the editor: block `colors`, `darkColors`, `font`, `effect`, and the picture focal point.

   This is the cheapest way to add visual range. Follow the `levuche-new-section` checklist for each.

2. **Real section previews in the add-section picker.** Today each section shows a group icon placeholder (`edit/section-picker.tsx:34-50`). The renderer is already shared, so a static-rendered thumbnail per block and look is straightforward. It is also the foundation of a catalogue.
3. **Design packs as data.** Move `SITE_LOOKS` (code constants, `ui/src/system/looks.ts:17-24`) into a versioned JSON format: theme + `sectionDefaults` + style presets + optional page CSS + default grid layouts. Validate it with the existing `contrastIssues` and `customStyleIssues`. This one unit expresses the requested _Minimal / Editorial / Bento / Bold / Commerce_ directions, and it is the natural sellable item.
4. **Versioned item contract.** Add `version` and a `migrate()` function per block, store the version with each saved instance, and record the ui version in each published version. Every marketplace feature depends on this.
5. **Finish #197.** Pack sections in drafts, `pack_grants` and retiring `KEPT_FREE` turn the existing purchase flow into something a creator can use.

## Patterns from tile-based page builders (summary)

Tile-based link-in-bio builders commonly use these patterns:

- Each tile declares metadata: name, author, licence, an accessibility rating, cookie information, props, and min/max size, where the size can depend on props.
- The editor form is generated from the prop types.
- Tiles use generous rounding (about 24 px), compact padding (about 16 px) and soft shadows.

Levuche already has most of the equivalent machinery:

- `BlockInfo` holds privacy, accessibility, grid kind and size.
- `settingsToJsonSchema` generates schemas from settings.
- `BLOCK_SIZES` and `gridWhen` give per-kind and per-setting tile sizes.

The remaining gaps for tile-style pages are:

- per-item **author/licence/version** metadata;
- live **previews** in the picker;
- per-tile visual presets;
- **embeds that run on the live page**. Many builders frame third-party players; Levuche deliberately shows a cover plus a link, which is a privacy and performance trade-off to keep.

Re-implement general patterns in Levuche's own way. Never copy another product's brand, themes, templates or creators' pages.

## Things checked against the docs that turned out stale

These docs are claims the next session will trust. Fix them in the same PR as the related work (repo rule):

- `app/.claude/skills/app-editor-dashboard/SKILL.md:1415` says `EDITOR_BLOCKS` holds 28 blocks; the code has 46.
- `app/docs/SITES.md:1083` says "23 core blocks".
- `ui/.claude/skills/ui-blocks/SKILL.md:61-63` says the app starts pages with `exampleStarter`; it uses `exampleCopy` (`app/src/lib/example-start.ts:82`).
- `ui-blocks` rule 7, "exactly 3 endless movers", is outdated: drifting backgrounds, background video and carousel autoplay also loop. All of them have pause controls.
- A comment at `app/src/lib/blocks.ts:165-170` says selling sections are added only by agents; creators can add them from the menu.
- Token version labels disagree: v2.1 in `design/tokens`, v1.1 in the ui header, v2.0 in kit.
