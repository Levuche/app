# Levuche editor: gap analysis and roadmap

Audit date: 18 Dec 2026. This document plans work; nothing in it has been built.

Evidence is in:

- [LEVUCHE_EDITOR_AUDIT.md](LEVUCHE_EDITOR_AUDIT.md)
- [LEVUCHE_COMPONENT_INVENTORY.md](LEVUCHE_COMPONENT_INVENTORY.md)
- [LEVUCHE_DESIGN_SYSTEM_AUDIT.md](LEVUCHE_DESIGN_SYSTEM_AUDIT.md)
- [LEVUCHE_MARKETPLACE_READINESS.md](LEVUCHE_MARKETPLACE_READINESS.md)

Every item follows the repo rules:

- plan roles first (`app-roles`, `docs/ROLES.md`);
- for any section or setting, follow `levuche-new-section`;
- do the UI review at 320, 390, 1024 and 1440 px in light and dark (`levuche-ui-review`);
- update the matching skill in the same PR.

Branches come from `dev`, and the owner merges.

**Effort key:** S ≈ ≤2 days · M ≈ 3–7 days · L ≈ 2–4 weeks · XL > 1 month, for one engineer who knows the codebase.

## 1. Prioritised gap analysis

Each item is listed as status, then evidence, then user impact.

### P0: content integrity and safety

**P0-1. Section custom CSS can cover the page**

- **Status:** Broken. Confirmed in a browser.
- **Evidence:**
  - The sanitiser accepts `&{position:absolute;inset:0;z-index:99999}`, self `transform`, `content:` text and endless animations.
  - The guard rule is in `@layer base` (`ui/src/tokens.css:221-225`).
  - Design-system audit §4 and §10.2.
- **Impact:** A section can paint arbitrary text over a levuche.page page (phishing and moderation risk), and loop motion past reduced-motion.
- **Effort:** S–M.
- **Dependencies:** ui release, then an app bump.

**P0-2. Deploys re-render every live page with no version record**

- **Status:** Missing (architecture).
- **Evidence:** `app/sites/src/serve.ts:1334,1472`; no version field in `app/src/lib/db.ts:180-245`.
- **Impact:** A ui regression changes creators' live pages silently, and rollback can't restore old output.
- **Effort:** M for a render-diff gate plus ui version per version; L for per-block versions and migrations (P2-1).
- **Dependencies:** none for the first step.

**P0-3. Retiring a section from the menu deletes it from live pages**

- **Status:** Missing guard.
- **Evidence:** `app/src/lib/blocks.ts:158-162,515-518,1029-1031`.
- **Impact:** Silent loss of published content.
- **Effort:** S.
- **Dependencies:** none.

### P1: polished, reliable editor and visuals

**P1-1. Focus ring fails contrast on dark pages**

- **Status:** Broken (WCAG 1.4.11).
- **Evidence:** `app/sites/src/site.css:30-33`; about 1.45:1 on dark pages.
- **Impact:** Keyboard users can't see focus.
- **Effort:** S.
- **Dependencies:** ui `--site-focus` token.

**P1-2. Mid-word breaks in narrow items on phones**

- **Status:** Broken (observed).
- **Evidence:** `ui/src/tokens.css:2475-2486`; showcase at 390 px.
- **Impact:** Pages look broken on the most common screen.
- **Effort:** S.
- **Dependencies:** ui release. Check "old pages".

**P1-3. No general undo/redo**

- **Status:** Partial.
- **Evidence:** `edit/page-editor.tsx:1378-1384`; `edit/arrange-board.tsx:200-275`.
- **Impact:** A mistaken change can't be reverted, so creators are afraid to experiment.
- **Effort:** L.
- **Dependencies:** P1-4 (a state reducer).

**P1-4. `page-editor.tsx` monolith**

- **Status:** Maintainability risk.
- **Evidence:** 2,981 lines, about 50 hooks, no unit test.
- **Impact:** Slows every editor feature.
- **Effort:** L, incremental.
- **Dependencies:** none.

**P1-5. Delete with no confirm on a focused frame**

- **Status:** Partial.
- **Evidence:** `ui/src/system/block-frame.tsx:263`.
- **Impact:** Accidental loss (undo lasts only 10 s).
- **Effort:** S.
- **Dependencies:** P1-3 makes it moot.

**P1-6. Multi-step add isn't atomic**

- **Status:** Partial.
- **Evidence:** `edit/page-editor.tsx:977-1001`.
- **Impact:** Blank or misplaced sections when a call fails.
- **Effort:** S–M.
- **Dependencies:** none.

**P1-7. Picker has no section previews**

- **Status:** Missing (documented).
- **Evidence:** `edit/section-picker.tsx:34-50`.
- **Impact:** Creators can't see what they add; discovery suffers.
- **Effort:** M.
- **Dependencies:** a static-render thumbnail job (also P2-4).

**P1-8. No focal-point control for pictures**

- **Status:** Missing in the editor (ui supports it).
- **Evidence:** `ui/src/system/image.ts:43-93`; nothing in `app/src`.
- **Impact:** Bad crops on cards and tiles (seen on the showcase).
- **Effort:** S–M.
- **Dependencies:** none.

**P1-9. ui look features hidden from the editor**

- **Status:** ui only.
- **Evidence:** `app/src/lib/blocks.ts:252-290`. Hidden: `colors`, `darkColors`, `font`, `effect` (no tilt) and `cards`; full palette editing is missing.
- **Impact:** Less personalisation than the engine supports.
- **Effort:** M.
- **Dependencies:** `levuche-new-section` for each.

**P1-10. Built ui blocks not offered**

- **Status:** ui only.
- **Evidence:** 16 core blocks, including `pricing-table`, `service-card`, `course-card`, `event-card`, `action-card`, `lead-magnet` and `tip-jar` (inventory §2).
- **Impact:** Missing conversion and portfolio blocks.
- **Effort:** S–M each.
- **Dependencies:** Commerce ones wait on selling (#340).

**P1-11. Device switch hidden below 1024 px**

- **Status:** Partial.
- **Evidence:** `edit/page-editor.tsx:2414-2416`.
- **Impact:** Tablet and phone editors can't check computer layouts.
- **Effort:** S.
- **Dependencies:** none.

**P1-12. Three breakpoint systems**

- **Status:** Inconsistent.
- **Evidence:** Design-system audit §5.
- **Impact:** Confusing per-device behaviour; `hideOn` ignores the preview width.
- **Effort:** M.
- **Dependencies:** "old pages" checks.

**P1-13. Published stylesheet completeness is untested**

- **Status:** Missing test.
- **Evidence:** `app/sites/src/site.css:7-18`, which omits `order-view.tsx`.
- **Impact:** A missing class shows up only on live pages.
- **Effort:** S.
- **Dependencies:** none.

**P1-14. Editor CSP frames only YouTube and Stripe**

- **Status:** Unverified in the editor.
- **Evidence:** The enforced `frame-src` on the app.levuche.com showcase response lists `youtube-nocookie.com` and Stripe only (`next.config.ts:122`).
- **Impact:** Pressing play on Spotify, SoundCloud or calendar sections in the editor preview probably fails.
- **Effort:** S.
- **Dependencies:** none.

**P1-15. `pack-row` drawn as `FeaturedPack`**

- **Status:** Bug candidate.
- **Evidence:** `app/src/components/page-blocks.tsx:344-349`.
- **Impact:** "Product in a list" looks like a card.
- **Effort:** S.
- **Dependencies:** selling owner.

**P1-16. Stale docs and skills**

- **Status:** Drift.
- **Evidence:** Audit summary, "stale" list.
- **Impact:** Misleads the next session.
- **Effort:** S.
- **Dependencies:** none.

### P2: marketplace expansion

**P2-1. Per-block version and `migrate()`; version stored per instance and per published version**

- **Status:** Missing.
- **Evidence:** Marketplace readiness §2–3.
- **Impact:** Prerequisite for sold updates.
- **Effort:** L.
- **Dependencies:** P0-2.

**P2-2. #197: pack sections in drafts, `pack_grants`, retire `KEPT_FREE`**

- **Status:** Planned.
- **Evidence:** `app/src/lib/section-menu.ts:96-122`; `app/src/lib/selling-copy.ts:1072`.
- **Impact:** Bought packs do nothing today.
- **Effort:** M–L.
- **Dependencies:** owner go-ahead.

**P2-3. Rollback and render-time pack enforcement**

- **Status:** Missing.
- **Evidence:** `publish/actions.ts:242-253`; `app/src/lib/billing-events.ts:330`.
- **Impact:** Revenue leak once packs are sold.
- **Effort:** S (rollback); M (render policy).
- **Dependencies:** P2-2 and an owner decision.

**P2-4. Catalogue UX: details sheet, filters, in-app template gallery, preview on own content**

- **Status:** Partial.
- **Evidence:** Marketplace readiness §1 and §4.
- **Impact:** Discovery and conversion of paid items.
- **Effort:** L.
- **Dependencies:** P1-7.

**P2-5. Design packs as data (looks, section defaults, presets, layouts)**

- **Status:** Missing.
- **Evidence:** `ui/src/system/looks.ts:17-24`; design-system audit §10.3.
- **Impact:** The unit for the five design directions and for selling.
- **Effort:** L.
- **Dependencies:** P1-9; token pipeline (P2-7).

**P2-6. Section groups (saved multi-section bundles) and reusable saved sections**

- **Status:** Missing (only look presets exist).
- **Evidence:** `app/src/lib/style-presets.ts`.
- **Impact:** Reuse across pages; sellable sections.
- **Effort:** M–L.
- **Dependencies:** P2-1.

**P2-7. Token pipeline: generated scales, sync test, focus, shadow and motion tokens**

- **Status:** Partial (manual sync).
- **Evidence:** Design-system audit §2 and §10.1.
- **Impact:** Consistency; foundation for packs.
- **Effort:** M.
- **Dependencies:** none.

**P2-8. Provenance and licence metadata; example-picture licences; ui `THIRD_PARTY_NOTICES`**

- **Status:** Missing.
- **Evidence:** Marketplace readiness §6.
- **Impact:** Legal precondition for selling templates.
- **Effort:** S–M.
- **Dependencies:** owner.

**P2-9. Legal for third-party authors (SDK licence, author agreement, CLA)**

- **Status:** Missing.
- **Evidence:** `*/LICENSE.md` (PolyForm Noncommercial).
- **Impact:** Blocks any outside supply.
- **Effort:** — (legal work, not engineering).
- **Dependencies:** owner.

### P3: advanced visual capabilities

**P3-1. Tabs block; container or nested section**

- **Status:** Missing.
- **Evidence:** Inventory §4F.
- **Impact:** Richer page structure.
- **Effort:** M each.
- **Dependencies:** no-script design (CSS `:has` or `details`).

**P3-2. Feature comparison table; standalone button block**

- **Status:** Missing.
- **Evidence:** Inventory §4A and §4E.
- **Impact:** Conversion.
- **Effort:** S–M.
- **Dependencies:** —

**P3-3. Per-device typography and spacing; fluid type; line-height and measure tokens**

- **Status:** Missing.
- **Evidence:** Design-system audit §3.
- **Impact:** Finer responsive polish.
- **Effort:** M.
- **Dependencies:** P1-12.

**P3-4. Per-tile height alignment and tile presets on grid pages**

- **Status:** Missing.
- **Evidence:** Showcase observation.
- **Impact:** Tighter bento compositions.
- **Effort:** M.
- **Dependencies:** P2-5.

**P3-5. Custom shapes and masks; overlap layering presets; free (contrast-checked) gradients; texture images**

- **Status:** Missing or Partial.
- **Evidence:** Inventory §4F.
- **Impact:** Expressive looks.
- **Effort:** M each.
- **Dependencies:** sanitiser and contrast checks.

**P3-6. Self-hosted web-font catalogue**

- **Status:** Missing (system stacks plus uploads).
- **Evidence:** `ui/src/system/typography.ts:74-171`.
- **Impact:** Brand expression.
- **Effort:** M.
- **Dependencies:** font licences; CSP `font-src` is the app origin.

**P3-7. Live data for the 11 locked feed and developer blocks**

- **Status:** Missing (no fetchers).
- **Evidence:** `app/src/lib/blocks.ts:216`.
- **Impact:** Social and dev feeds.
- **Effort:** L.
- **Dependencies:** privacy and caching design.

**P3-8. Multi-page sites in the editor**

- **Status:** Missing (schema ready).
- **Evidence:** `app/src/app/(app)/sites/[workspaceId]/edit/page.tsx:66`; `app/migrations/0001_sites_pages_versions.sql:42-58`.
- **Impact:** Case studies and portfolios.
- **Effort:** XL.
- **Dependencies:** milestone R3.

Not listed as gaps, because they work: the shared renderer, the no-script live pages, autosave with conflict refusal, keyboard reordering and arranging, the bento grid with per-screen layouts, contrast auto-fix, uploads, the 235 templates with apply modes, and pack purchase.

## 2. Five highest-priority improvements

1. **Harden section custom CSS (P0-1).**
2. **Protect live pages from deploys (P0-2 and P0-3).** Add a render-diff gate, store the ui version per published version, and decouple "renderable" from "offered".
3. **Accessibility and phone polish (P1-1 and P1-2).** Fix the focus token and word-breaking. Both are small changes with high visibility.
4. **Editor state reducer, then real undo/redo (P1-4, P1-3, P1-5, P1-6).**
5. **Section previews and exposing built features (P1-7 to P1-10).** This is the cheapest path to an editor that matches modern tile-based builders.

## 3. Phased roadmap

### Phase 0: safety and integrity (about 1–2 weeks)

**Objective.** No section can escape its box, and no deploy or menu change can silently alter or delete published content.

**Features**

- P0-1: custom-CSS hardening.
- P0-3: renderable ≠ offered.
- P0-2, step one: CI render-diff over anonymised published snapshots, plus `ui_version` on `versions`.
- P1-13: published-CSS completeness test.

**Existing files affected**

- `ui/src/system/custom-style.ts`
- `ui/src/tokens.css:211-225`
- `app/src/lib/blocks.ts` (`blockPanel` and `readyProps`)
- `app/src/lib/db.ts` (`publish`)
- `app/sites/src/site.css`
- `app/sites/build-css.mjs`

**New files**

- `ui/e2e/custom-style-escape.spec.ts`
- a migration `00xx_version_ui.sql`
- `app/sites/src/css-complete.test.ts`
- `scripts/render-diff.mjs`

**Risks**

- Badge and tag `edge` placements deliberately overhang the section. Clipping (`contain: paint`) must exempt them, or self-position rules must be refused instead.
- Existing pages using the newly refused properties stop drawing their CSS. Count them in D1 first; that is an owner step.

**Testing**

- New Playwright escape specs.
- The sanitiser's unit cases.
- The "old pages draw the same" specs.
- `no-script-sections`.
- `serve.test`.

**Acceptance criteria**

- Every escape vector from the design-system audit §4 is refused, or rendered inside the section box, at 320–1440 px.
- Removing a type from `EDITOR_BLOCKS` in a test keeps it on a published page.
- The render-diff job fails on a deliberate change.

### Phase 1: editor polish (about 4–6 weeks)

**Objective.** Reliable, forgiving editing, and pages that look right on phones.

**Features**

- P1-1 and P1-2 (tokens and word-break).
- P1-4: extract a `useReducer` page model from `page-editor.tsx`, one panel at a time.
- P1-3: undo/redo over that model.
  - Command objects for setting changes, add, remove, move, arrange and design.
  - Inverse operations go through the same compare-and-set saves.
  - History lasts the session, capped at about 100 steps.
  - Ctrl/Cmd+Z and Ctrl/Cmd+Shift+Z.
  - Arrange board history merges into it.
- P1-5, P1-6 (one `addSection` server action that inserts, saves props and positions in one D1 batch), P1-11, P1-14, P1-15, P1-16.

**Existing files affected**

- `ui/src/tokens.css`
- `app/sites/src/site.css`
- `edit/page-editor.tsx`
- `edit/arrange-board.tsx`
- `edit/actions.ts`
- `ui/src/system/block-frame.tsx`
- `next.config.ts` (frame-src)
- `app/src/components/page-blocks.tsx`
- the skills listed as stale

**New files**

- `edit/editor-state.ts` (reducer and commands) with `editor-state.test.ts`

**Risks**

- Undo across teammates' changes needs the existing conflict refusal to stay. An undo that conflicts must refuse and explain, not overwrite.
- The reducer refactor touches the busiest file. Do it in small PRs behind e2e.

**Testing**

- Reducer unit tests.
- Existing editor e2e (45 + 15 + 8 tests).
- New undo e2e.
- axe.
- The UI review at 320, 390, 1024 and 1440 px.

**Acceptance criteria**

- Any edit, reorder, arrange or design change can be undone and redone.
- No section ever appears blank after a failed add.
- A focus ring of 3:1 or more on every look in dark.
- No mid-word breaks in the "longest real word" story at 320 px.

### Phase 2: discovery and personalisation (about 4–6 weeks)

**Objective.** Creators can see what they add, and can reach the visual range the engine already has.

**Features**

- P1-7: a thumbnail job. Render each offered block with sample settings in each look through the shared renderer, then rasterise with Playwright in CI.
- P1-8: focal point.
- P1-9: expose `colors`, `darkColors`, `font`, `effect` (float, pulse, shimmer), `cards` and the full palette behind "All colours".
- P1-10: offer the non-commerce built blocks (`action-card`, `service-card`, `lead-magnet` if forms allow, `pricing-table` as plans only, `event-card`), each through `levuche-new-section`.
- P1-12: one breakpoint system.

**Existing files affected**

- `edit/section-picker.tsx`
- `app/src/lib/blocks.ts`
- `app/src/lib/section-menu.ts`
- `edit/design-panel.tsx`
- `app/src/components/settings/picture.tsx`
- `ui/src/system/look.ts`
- `ui/src/system/item-layout.ts`
- `ui/src/system/grid.ts`

**New files**

- `scripts/section-thumbs.mjs`
- `public/sections/<id>-<look>.webp`
- a help guide in `docs/help/editing.md`

**Dependencies.** ui releases, and the website gallery entries for each new section (`levuche-new-section` step 3).

**Risks**

- Thumbnail drift when a block changes. Regenerate them in the ui release workflow.
- Exposing own colours raises contrast risk. Keep the `STYLE_CHECKS` warnings.

**Acceptance criteria**

- Every picker row shows a real drawing.
- The focal point survives save, reload and publish.
- The new settings pass `no-script-sections` and the every-setting specs.
- `hideOn` follows the preview width.

### Phase 3: marketplace foundations (about 6–10 weeks)

**Objective.** Paid packs work end to end, items are versioned, and design packs exist as data.

**Features**

- P2-1: block `version` and `migrate()`, with the instance version stored.
- P2-2: #197 and `pack_grants`.
- P2-3: rollback gates, plus the render policy the owner decides.
- P2-7: token pipeline.
- P2-5: the `DesignPack` format, converting the 6 looks and adding _Minimal_, _Editorial_, _Bento_, _Bold accent_ and _Commerce_ packs.
- P2-8: provenance and licence fields.

**Existing files affected**

- `ui/src/system/registry.ts` (`BlockInfo`)
- `ui/src/system/looks.ts`
- `app/src/lib/blocks.ts` (`savedProps` and `readyProps`)
- `app/src/lib/section-menu.ts`
- `app/src/lib/selling/gates.ts`
- `publish/actions.ts`
- `app/src/lib/billing-events.ts`
- `app/src/lib/example-start.ts`
- `design/tokens/*`

**New files**

- migrations for `pack_grants` and `blocks.version`
- `ui/src/system/design-packs/*.ts`
- `ui/src/system/migrate.ts`
- `ui/e2e/design-packs.spec.ts`

**Dependencies.** The owner's go-ahead on #197 and #340, and pack prices in Buildbase.

**Risks**

- Migration bugs touch every saved page. Run migrations on read first, and write back only on the next save.
- Gate on the render-diff from Phase 0.

**Acceptance criteria**

- A creator who owns a pack can add its sections, publish, and roll back only to versions they're entitled to.
- Every design pack passes contrast, sanitiser and example checks, and applying one never changes words or pictures.

### Phase 4: catalogue and templates (about 4–8 weeks)

**Objective.** A browsable in-editor catalogue of blocks, section groups, design packs and templates, free and paid.

**Features**

- P2-4: details sheet, filters, the in-app template gallery, and a preview on the creator's own content (an in-memory draft copy).
- P2-6: section groups and reusable saved sections.
- Per-item entitlements (`item-<id>` features).

**Risks.** Catalogue performance with many thumbnails. Use static assets and lazy loading.

**Acceptance criteria**

- A creator can find, preview on their own page, buy, add and later update an item.
- Owned, locked and free states are enforced on every server path.

### Phase 5: advanced visuals (ongoing)

P3 items, each as its own `levuche-new-section` issue, ordered by creator demand:

1. Tabs and comparison.
2. Per-tile alignment and presets.
3. Per-device type and spacing.
4. Shapes and masks.
5. The web-font catalogue.
6. Feed fetchers.
7. Multi-page.

Third-party authors stay out of scope until the P2-9 legal work is done. Even then, accept **data-only** items (design packs, section groups, templates) and never block code: the live-page no-script model can't host it.

## 4. Testing requirements (every phase)

| Check          | Command                                                     | Notes                                                        |
| -------------- | ----------------------------------------------------------- | ------------------------------------------------------------ |
| app check      | `npm run check`                                             | lint, format, typecheck                                      |
| app unit tests | `npm test`                                                  | Baseline on 18 Dec 2026: **1,661 pass, 0 fail**.             |
| app e2e        | `npm run e2e:build && npm run e2e`                          | Not run during this audit.                                   |
| ui checks      | `npm run check`, `npm run test:e2e`, `npm run test:stories` | ui typecheck passed on 18 Dec 2026.                          |
| UI review      | `levuche-ui-review`                                         | Screenshots in light and dark at 320, 390, 1024 and 1440 px. |
| Live check     | `levuche-live-check`                                        | On sites-dev, with no script, on a phone and a computer.     |
