# Levuche design-system and styling audit

Audit date: 18 Dec 2026. Read-only. Part of the editor audit; start with [LEVUCHE_EDITOR_AUDIT.md](LEVUCHE_EDITOR_AUDIT.md).

## Scope and conventions

Scope:

| Package                | Version | What it holds                                       |
| ---------------------- | ------- | --------------------------------------------------- |
| `ui` (`@levuche/ui`)   | 0.28.0  | Creator-page tokens `--site-*`, looks, settings     |
| `kit` (`@levuche/kit`) | 0.6.1   | App chrome tokens `--lv-*`                          |
| `design/tokens`        | v2.1    | Token source and brand                              |
| `app`                  | —       | Editor Design panel and the levuche.page stylesheet |

Paths are relative to the Levuche org root. Verification tags:

| Tag   | Meaning                         |
| ----- | ------------------------------- |
| **V** | The code path was read.         |
| **R** | Also exercised by running code. |
| **U** | Unverified.                     |

What was run:

| Check                                                        | Result                                                                                                    |
| ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------- |
| ui `npm run typecheck`                                       | Passed                                                                                                    |
| `app` unit tests                                             | 1,661 passed, including `custom-style.test.ts` and `design.test.ts` (every look × colour passes contrast) |
| ui's custom-CSS sanitiser, run on crafted inputs             | Results in §4                                                                                             |
| Focus-ring contrast                                          | Computed with the WCAG formula                                                                            |
| ui Playwright specs (`custom-style`, `own-icon`, `contrast`) | **Not run.** The dev server timed out here.                                                               |

Three sections are mine, outside the styling investigation: §9 (observed on a real page), §10 (the proposed design system) and §11 (design directions).

## 1. CSS architecture

### Tailwind v4 wiring

- No `tailwind.config.*`. Everything is CSS-first:
  - App: `app/src/app/globals.css:1-12` → `@import 'tailwindcss'`, `@levuche/kit/theme.css`, `@levuche/kit/app.css`, `@levuche/ui/tokens.css`, `@source '../../node_modules/@levuche/ui/src'`; own `@theme` at :23. **V**
  - Published sites: `app/sites/src/site.css:4-17` imports tailwind (`source(none)`), kit theme, ui tokens, and explicit `@source` lists; `app/sites/build-css.mjs` builds a minified sheet that the Worker inlines into every page (`<style>${css}</style>`, `app/sites/src/render.tsx:179`). **V**
- ui exposes tokens to Tailwind via `@theme inline` blocks that map utilities to runtime CSS vars (so values can change per element at runtime):
  - Size presets → `min-h-control*`, `max-w-site`, `max-w-site-wide`: `ui/src/tokens.css:385-432`. **V**
  - Colours/radii → `bg-site-*`, `text-site-*`, `rounded-site`, `rounded-site-button`: `ui/src/tokens.css:434-453`. **V**
  - Block look → `p-block`, `gap-block-gap`, `text-block`, `text-block-title`, `rounded-block`, `rounded-block-inner`, `bg-site-button`, `*-site-field*`: `ui/src/tokens.css:2213-2228`. **V**
  - One custom `@utility mask-fade-x` (`ui/src/tokens.css:2234`). **V**
- Kit: `@custom-variant dark` on `[data-lv='dark']` (`kit/src/theme.css:18`); `--lv-*` light on `:root:not([data-lv]), [data-lv='light']` (:24-25), dark at :67, `@theme inline` mapping at :139, focus ring at :307-312, control sizes at :321-337. **V**

### How tokens become per-block utilities

Block-level choices are **data attributes → CSS variables**, never class changes:
`[data-block]` sets `--block-pad/gap/title/text/radius` (`tokens.css:508-514`), `[data-block-size='sm'|'lg']` (:515-526), `[data-radius=…]` (:527-541), tones `[data-tone=accent|band|notice|inset]` swap `--site-*` inside the block (:548-585). `look.ts` (`lookProps`) writes those attributes (`ui/src/system/look.ts:330-460`). So `p-block` = `padding: var(--block-pad)` resolves differently per block. **V**

### Runtime theme application

`<CreatorTheme>` (`ui/src/system/theme.tsx:~600-706`) renders a wrapper `div` with:

- `data-site="light|dark|auto"` (:668), optional `data-site-version="dark"` (:671-673);
- **inline `style`** from `siteThemeStyle(drawn)` (:675) — creator colours become `--site-*` (and `--site-light-*`/`--site-dark-*` for auto) inline custom properties; `COLOR_VARS` at theme.tsx:~285;
- data attributes from `siteThemeAttributes` (text size, page width, section gap, cards, hover, entrance…);
- inline `<style data-site-fonts>` for uploaded `@font-face` (:683) and `<style data-site-custom>` for scoped custom CSS (:686-690). **V**

### Light / dark / auto

- `SITE_SCHEMES = ['light','dark','auto']` (`theme.tsx:~123`). `[data-site='light'|'dark']` defaults (`tokens.css:227-262`); `[data-site='auto']` reads `--site-light-*` with fallbacks and switches on `@media (prefers-color-scheme: dark)` to `--site-dark-*` (:264-311). **V**
- Per-section dark colours (`BlockLook.darkColors`) via `[data-dark-colors~=…]` with `!important` (:313-384). **V**
- Editor can preview the dark version alone (`data-site-version='dark'`). **V**
- Separate heading colours for dark (`darkHeadingColor`, `darkSubheadingColor`) in `SiteTheme` (theme.tsx:~200-215). **V**
- No in-page visitor toggle (live pages run no script, see CSP). **V**

### Fonts

- Creator pages: **no web fonts by default**. `SITE_FONTS` = 16 system font stacks (plain, rounded, book, code, heavy, grotesque/Swiss, humanist, geometric, elegant, condensed, newspaper, fashion, slab, antique, typewriter, handwritten) at `ui/src/system/typography.ts:74-171`; looks use the same stacks (`looks.ts:36-39`). **V**
- Creator uploads: `SiteFontFace`, max 8 (`MAX_FONT_FACES`, typography.ts:237), woff2/woff/ttf/otf (:225), `font-display: swap`; src regex allows **any https host or same-site path** (typography.ts:264-266). The app serves uploads at `app/src/app/fonts/[file]/route.ts` and preloads them (`pageFontPreloads`, `app/src/lib/design.ts:2057`; `render.tsx:102-116`). **V**
- Published CSP allows fonts only from the app origin (`app/sites/src/visitor.ts:95-103`), so ui's "any https" font src silently fails on levuche.page unless uploaded through the app. Inconsistency, low risk. **V**
- App chrome: Inter + Sora **self-hosted** via `next/font/local` (`app/src/app/layout.tsx:18-26`). **V**
- Font roles: `font`, `headingFont`, `displayFont`, `highlightFont` on `SiteTheme` (theme.tsx:~150-185); headings pick `--site-heading-font` (`tokens.css:24-28`). Text-size presets compact/normal/large rewrite Tailwind's `--text-*` scale inside `[data-site]` (`tokens.css:35-58`). **V**

---

## 2. Token inventory

| Group            | Creator pages (`--site-*`, ui)                                                                                                                                                                                                                             | Product (`--lv-*`, kit/design)                                                                           |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Colour           | 15 slots: bg, surface, surface-2, border, text, text-2, link, accent, on-accent, band, on-band, notice, on-notice, danger, danger-bg (`tokens.css:227-262`), plus derived `--site-button`, `--site-on-button`, `--site-field*`, `--site-page-*` (:461-493) | ~45 incl. soft/hover/active states, overlay, skeleton, tooltip (`design/tokens/levuche-tokens.css:2-37`) |
| Type scale       | Tailwind default `text-xs…5xl`, rescaled by `data-text-size` (:35-58); `--block-title/text` × `--site-title-scale/--site-text-scale` (:508-526)                                                                                                            | `--lv-app-*` 8 sizes w/ line-heights (design tokens :43-45) + kit's 5-step scale (SKILL)                 |
| Spacing          | Tailwind 4px scale; block `--block-pad`/`--block-gap` ×3 sizes; page gap 1/1.5/2rem (:88-96); `--site-section-gap` ≤96px; section space ≤96px (`space.ts:22`)                                                                                              | 4px grid, layout widths (design :50)                                                                     |
| Radius           | `--site-radius` (16px default), `--site-button-radius`; corners presets 4/16/28px (theme.tsx:~300), buttons 4/12/9999; block radii 0/8/16/28/32px (`tokens.css:527-541`); exact 0-48px (`sizing.ts:29`)                                                    | `--lv-app-radius-xs..xl` 4–16                                                                            |
| Shadow           | Block `shadow` = **Tailwind default `shadow-sm/md/lg`** (`look.ts:330-332`), not tokenised/tinted; surface shadows tinted in own colour (`surface.ts:57`); card style `raised` tints with accent (`tokens.css:1965`)                                       | `--lv-shadow-xs/md/lg`                                                                                   |
| Border           | Single `--site-border` colour; widths hard-coded in components (`border`, `border-2`)                                                                                                                                                                      | `--lv-line`, `--lv-line-strong`                                                                          |
| Widths           | `--levuche-site` 420→576px, `site-wide` 640→768 at 48rem (:399-414); theme width 320–1440px (`sizing.ts:23-25`); grid max 72rem (`site-grid.tsx:139`)                                                                                                      | `--lv-app-content/form/panel/sidebar`                                                                    |
| Breakpoints      | **Three different systems** (see §5)                                                                                                                                                                                                                       | Tailwind defaults                                                                                        |
| Motion durations | Hard-coded per rule (0.15s/0.3s/0.45s/0.6s/30s…, e.g. :1762, :1842, :2137-2146, :2304); no duration tokens                                                                                                                                                 | `--lv-duration-fast/base/slow` 120/180/240ms, eases (design :53-54)                                      |
| Focus ring       | **No `--site-focus` token** (grep: 0 hits). See §7                                                                                                                                                                                                         | `--lv-focus`                                                                                             |
| Controls         | `--levuche-control*` 44/48/52px, +4px on coarse pointer (:399-413) — duplicated in kit (`kit/src/theme.css:321-337`) "change both together"                                                                                                                | `--lv-app-control*`                                                                                      |
| Z-index          | none                                                                                                                                                                                                                                                       | `--lv-z-*`                                                                                               |

### Consistency (grep over `ui/src/{organisms,molecules,atoms,templates}/*.tsx`)

- Real hex colour literals in components: **13**, of which 6 are QR defaults `#000/#fff` (`organisms/qr-code.tsx:75-76,119-120,161-162`), the rest JSDoc examples (`links.tsx:55,148`, `profile.tsx:87`, `link-tile.tsx`). (Naive `#xxx` grep gives 106, almost all `ui#295`-style issue refs.) **R**
- Hex in `system/*.ts`: looks.ts 132 (look palettes), contrast.ts 26, social.ts 23 (brand colours), surface 5, header-style 4 … — data, not styling. **R**
- Arbitrary values: `text-[Npx|rem]` 0, `shadow-[` 0, `leading-[` 0, `rounded-[` 4 (`rounded-[inherit]` ×3, `rounded-[2px]` developer.tsx:262), `tracking-[0.08em]` 1 (form.tsx:175), `min-h-[22rem]` (event-card.tsx:391), `bg-[color-mix(...)]` 3 (card-media.tsx:155, link-tile.tsx:84, event-card.tsx:411), `text-[1.15em]` + font var in highlighted-text.tsx:16, `animate-[…]` 7. Total `prop-[…]` arbitrary utilities ≈82, mostly CSS-var plumbing (`[grid-column:var(--grid-p-col)]`). **R**
- Type usage is overwhelmingly preset: text-sm 195, text-xs 54, text-block-title 23, text-base 11, larger sizes ≤9 each. `dark:` variant used 0 times in ui (theming is var-based). **R**
- Verdict: component layer is **very consistent**; the debt is in `tokens.css` (3,585 lines, hand-written selectors, magic numbers for durations/shadows/paddings) rather than components.

### Sync between design/tokens and ui/kit

- **Manual copy; no generator, no test.** `design/.claude/skills/design-tokens/SKILL.md:25-35`: edit the file, bump version, "list the matching change for kit / ui in the PR". grep for `levuche-tokens` in ui/kit tests: none. **V**
- `--site-*` light/dark values are currently identical between `design/tokens/levuche-tokens.css:60-73` and `ui/src/tokens.css:227-262` (lower-cased). **V**
- Version drift in prose: token file says v2.1 (line 1); ui header says "v1.1" (`ui/src/tokens.css:2`); kit says "v2.0" (`kit/src/theme.css:3`); design-tokens SKILL says "v1.2" (:17); design-system SKILL says "v2.0" (:15). **V**
- Design tokens only hold the sample creator palette ("Desi Origins"); everything else on creator pages (block sizes, radii, tones, patterns, motion) exists **only** in ui/tokens.css — design/tokens is not the source of truth for creator pages in practice.

---

## 3. Capability → source of truth

Key: (1) hardcoded in component, (2) per-block setting, (3) global theme/look, (4) page-level setting, (5) arbitrary CSS, (6) not supported. "ui-only" = implemented in ui but **not exposed in the app editor** (app exposes only LOOK keys at `app/src/lib/blocks.ts:252-290`; missing `colors`, `darkColors`, `font`, `effect` — comment: "own colours and the font for words comes later").

### Typography

| Capability           | Source                                                                                                                                                                                                                                                                 |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Font family          | (3)(4) page `font`/`headingFont`/`highlightFont` from 16 stacks or upload; (2) block `headingFont` (app offers as choice, blocks.ts:300-312); block `font` ui-only; (2) `titleStyle/detailStyle.family` on 5 card blocks (settings.ts:3075-3090, registry 5 uses); (5) |
| Font size            | (4) page `textSize` compact/normal/large; (2) block `size` sm/md/lg; `titleStyle.size` 10–48px (text-style.ts:41-42); button text 12–22px (button-style.ts:64-65); (5)                                                                                                 |
| Weight               | (2) titleStyle weights, name weights medium..black (name-style.ts:19), button weights, sheet titleWeight; (1) elsewhere; (5)                                                                                                                                           |
| Line height          | (1) only; (5)                                                                                                                                                                                                                                                          |
| Letter spacing       | (2) titleStyle `spacing` -3..6 (text-style.ts:44-45); (5)                                                                                                                                                                                                              |
| Alignment            | (2) block `align` start/center/end (settings.ts LOOK `align`)                                                                                                                                                                                                          |
| Text colour          | (3)/(4) theme text/text-2; page `headingColor`, `subheadingColor`, `highlightColor`; (2) block tone, `highlightColor`, titleStyle colour+opacity; block `colors` ui-only                                                                                               |
| Heading hierarchy    | (1) h3 default, `headingAs`, app makes them h2 on live page (`ui/.claude/skills/ui-blocks/SKILL.md:106-110`)                                                                                                                                                           |
| Text width / measure | (6) (only via (5))                                                                                                                                                                                                                                                     |
| Responsive type      | rem-based + visitor zoom only; no per-device sizes (6); (5) via `@media`/`@container`                                                                                                                                                                                  |

### Colour

| Capability                          | Source                                                                                                                                                                                                                                                                                              |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Background / text / accent / border | (3)(4) page palette — but **app Design panel exposes only accent ("Buttons and links") and page background** + heading/subheading/highlight colours (`design-panel.tsx:303-400`); full 11-slot palette only via look or agent/API. (2) tone (8 tones), `surface` own colour; block `colors` ui-only |
| Gradients                           | (2) block background gradient from **theme slots only** (stops = bg/surface/accent/band…, settings.ts LOOK background), angle, strength; surface `gradient` fill; (4) page background gradient/glow/layers (`app/src/lib/design.ts:165+`)                                                           |
| Hover colours                       | (3)(4) `hover` lift/tint/zoom/glow/none (theme.tsx:~68); (2) hover, cardHover, buttonHover, rowHover; colours derived, not choosable (5)                                                                                                                                                            |
| Opacity                             | (2) pattern strength, picture dim, text opacity ≥40% (text-style.ts:47); (5)                                                                                                                                                                                                                        |
| Light/dark                          | (4) scheme light/dark/auto with dark palette; (2) block darkColors ui-only                                                                                                                                                                                                                          |
| Theme presets                       | (3) `SITE_LOOKS` ×6 (clean, soft, bold, night, paper, terminal) `looks.ts:17-24`, each light+dark; (4) per-page style presets per section type, max 40 (`app/src/lib/style-presets.ts:17`); "inspired look" copy from another page (`app/src/lib/inspired-look.ts`)                                 |

### Spacing & layout

| Capability                         | Source                                                                                                    |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Padding                            | (2) block `size` → `--block-pad` .625/.875/1.25rem; (1) inside components; (5)                            |
| Margin / section spacing           | (4) `sectionGap` 0–96px; (2) `space.top/bottom` ≤96px (one-column pages only, tokens.css:84-125)          |
| Gap                                | (2) via size; (2) item layouts; (1)                                                                       |
| Content width                      | (4) `width` 320–1440px (sizing.ts:23-25) + frame "one column"/"profile beside"                            |
| Vertical rhythm                    | (1)/(4) gap only                                                                                          |
| Flex / grid                        | (1) components; (4) SiteGrid 10-col; (2) `itemLayout` stack/grid/carousel/masonry (item-layout.ts:27)     |
| Column counts / responsive columns | (2) items per phone 1–3, tablet 1–4, computer 1–6 (item-layout.ts:31-33); (4) grid arrangement per screen |
| Min/max dims                       | (1) BLOCK_SIZES per kind (grid.ts:~110-121), per-block grid size override                                 |
| Aspect ratio                       | (2) picture ratios auto/square/video/portrait/reel/wide (settings.ts RATIO_OPTIONS); even-row tile shapes |
| Overflow / positioning / layering  | (2) badge placement anchors (placement.ts:19-37); (5) otherwise                                           |
| Responsive ordering                | (4) per-screen grid arrangement (beside frame only); phone order = reading order                          |

### Borders, surfaces, effects

| Capability               | Source                                                                                                                  |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| Border width             | (1); (5)                                                                                                                |
| Border colour            | (3) `--site-border`; (2) outline tone/surface; (5)                                                                      |
| Radius                   | (4) corners/buttonShape or exact `radius`/`buttonRadius` 0–48px; (2) block radius 6 options                             |
| Shadows                  | (2) none/sm/md/lg; (3) cards `raised`; (4) section defaults; surface tinted shadow                                      |
| Surfaces                 | (2) `surface.fill` solid/gradient/soft/outline/glass (surface.ts:43-49); (3) cards flat/outline/raised/glass            |
| Glass                    | (3) cards `glass` = 72% surface + `backdrop-filter: blur(12px) saturate(1.2)` (tokens.css:1977-1983); (2) surface glass |
| Background images        | (2)(4) picture with dim, fade side, blur ≤MAX_BLUR, position; video ≤15s/8MB; layers ≤6 (background.ts:343)             |
| Patterns                 | (2)(4) lines, rings, dots, grid, waves, stars, grain (settings.ts LOOK background) + drift                              |
| Edge shapes              | (2) straight/wavy/scalloped/zigzag/torn (fill-effects.ts:29-35)                                                         |
| Image crop / focus point | (2) `PictureFocus {x,y}` → object-position (image.ts:43-56) + ratio                                                     |

### Interaction & motion

| Capability         | Source                                                                                                                        |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| Hover/focus states | (3)(2) hover/tap; focus ring (1)/global — not themeable (§7)                                                                  |
| Transitions        | (1) hard-coded in tokens.css                                                                                                  |
| Animation presets  | (4) entrance none/fade/rise/stagger + open/scroll trigger; (2) motion, itemEntrance, effect (ui-only), attention shine/wiggle |
| Button styles      | (2) `buttonStyle` (height 44–72, radius ≤32, text 12–22, weight, font, arrow) on 11 blocks; (4) via section defaults          |
| Link styles        | (3) `--site-link`; (1) underline styles                                                                                       |
| Loading states     | (1) Skeleton `motion-safe:animate-pulse` (atoms/skeleton.tsx:18), spinner                                                     |
| Reduced motion     | (1) global, see §6                                                                                                            |

### Responsive / per-device

| Capability            | Source                                                                                                             |
| --------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Breakpoints           | (1) fixed, three systems (§5); not configurable                                                                    |
| Per-device visibility | (2) `hideOn` phone/tablet/desktop — viewport `max-md` / `md:max-lg` / `lg` (look.ts:335-339), "not on a grid page" |
| Per-device spacing    | (6)                                                                                                                |
| Per-device typography | (6)                                                                                                                |
| Per-device layout     | (4) grid arrangement per screen; (2) items per device                                                              |
| Mobile variants       | (6) (no per-device prop overrides)                                                                                 |

### App page-level Design panel (what a creator actually gets)

`app/src/app/(app)/sites/[workspaceId]/edit/design-panel.tsx` (1,398 lines), in order:

1. **Look** — 6 SITE_LOOKS tiles (:229-275).
2. **Light or dark** — light/dark/auto (:282-299).
3. **Colours** — "Colours for" light/dark version when auto; Buttons and links (accent, with auto-adjust note), Page background, Words set apart, Headings, Subheadings (:303-400).
4. **Background** — plain/glow/fade/gradient/dots/grid/picture/layers (`app/src/lib/design.ts:165+`), ready pictures or upload, cover %, which part shows, fade from, soften, gradient direction, move, drift, glow corner (:418-780).
5. **Fonts and text size** — body/heading/highlight font, own uploads, compact/normal/large (`font-fields.tsx:115-176`).
6. **Movement** — section entrance, hover, plus DESIGN_MOTION_CHOICES (entranceWhen, tap, attention, sheetMotion) (:791-860).
7. **Layout on tablets and computers** — one column vs profile beside (:864-885).
8. **Rows of the page** — auto vs even (tiles) (:890-915).
9. **Arrange sections** — opens the arrange board (:921-950).
10. **Every section** — page-wide shadow, card surface, button style, badge style (`PAGE_SECTION_DEFAULT_SETTINGS`, ui settings.ts:2593) (:954-1000).
11. **Size and spacing** — width, section gap, corners, button corners in px (:1003-1040).
12. **Custom style** — page CSS (:1045-1056).
    Missing from the panel: direct editing of surface/surface-2/text/text-2/border/band/link colours, card style (`cards`), corner/button presets (only via look or px), per-device anything.

---

## 4. Custom CSS (`customCss` site + section) end-to-end

**Where edited:** page CSS in Design panel (`design-panel.tsx:1045-1056` → `withCustomCss`, `app/src/lib/design.ts:2069-2075`); section CSS as LOOK field `customCss`, `kind: 'sectionCss'`, panel "more", label "Custom style (advanced)" (`ui/src/system/settings.ts:2420-2429`); allowed in app (`app/src/lib/blocks.ts:269`). Also via AI agent tools `set_design.custom_css`, `set_section.customCss`, `check_custom_css` (`app/src/lib/agent/design-tools.ts:277,1751-1768`). **V**

**Sanitiser:** `ui/src/system/custom-style.ts` (1,566 lines) — own tokenizer + re-writer, nothing passes through verbatim (:1-37). **V**

- Caps: site 10,000 chars, section 6,000 (:39-48); ≤400 rules (:86); @-rule nesting ≤3 (:85). Over-length = whole style dropped (:1476-1490).
- Refused: backslash outside strings, control chars, unclosed comments/strings, `<` in strings, `javascript:/vbscript:/data:` in strings (:320-390); any function not in a ~90-item allowlist incl. `url()`, `image-set()`, `attr()`, `expression()` (:88-176, :660-676); `behavior`, `-moz-binding` (:179-184); `@import`, `@font-face`, any at-rule except `@media/@supports/@container/@keyframes` (:1390-1410); `position: fixed` (:734-745); nested rules (:1268-1277).
- Scoping: every selector prefixed with `[data-section-style="k<fnv-hash>"]` or `[data-site-style=…]`; subject gets `:not([data-block-frame],[data-edit-ui],[data-edit-ui] *)` (:77-78, :1190-1199); `html/body/:root` allowed only at start of a **site** selector, refused in section (:879-896); `& + x`, `& ~ x`, leading `+`/`~` refused (:1165-1185). Keyframes renamed `<key>-name` (:1325-1370).
- `</style>` break-out: media-query `<`/`>` are always written with spaces (`< /style >`), so no tag can form (:1241-1255); `CreatorTheme` comment at theme.tsx:686. **R**
- Containment CSS: `[data-site-style],[data-section-style]{position:relative;isolation:isolate}` **in `@layer base`** (`tokens.css:211-219`).

**Probe results.** `scopedCustomStyle` was bundled with esbuild and run on 18 inputs, plus 7 more in a second probe. **R**

> **Browser-confirmed (18 Dec 2026).** On the shared showcase page, which loads ui's real stylesheet, I gave a section the sanitiser's exact output for `& { position:absolute; inset:0; z-index:99999; background:red }`. The section grew to cover the whole first screen (1440×900), including the profile header, even though `isolation: isolate` was applied.
>
> One caveat: the attribute was applied to the block element, because that page has no saved section CSS. Re-check on a real saved page while fixing this.
>
> The reduced-motion bypass is still **U**.

- Refused correctly: `body{}` in section, `:root{}` in section, `@import`, `url()`, `@font-face`, `& + div`, `position:fixed` (rest of rule kept).
- **Accepted (escape vectors):**
  - `& { position:absolute; inset:-100vh -100vw; z-index:99999; background:red }` → emitted unchanged. Because the isolation rule is in `@layer base` and creator CSS is unlayered, the section **itself** can be repositioned and given a huge z-index; isolation only traps its children. Likely lets a section cover other sections, the footer/legal links and the "Get your own page" badge (`app/sites/src/site.css:36+`) on the published page, and possibly the editor preview chrome around it. **Confirmed in a browser** (see the note above).
  - `& { transform: translateY(-400px) }`, `filter: blur(20px)`, `opacity:0` accepted — visual escape/obfuscation.
  - `h2::after{content:"Pay here: evil.example"}` accepted — injected text not in DOM/accessibility tree, invisible to moderation that reads content.
  - `a[href^="https"]{display:none}` accepted (within own section; fine).
  - `* { animation: x 1s infinite !important }` + `@keyframes` accepted: creator animations bypass ui's reduced-motion gating; on levuche.page the global `*{animation:none !important}` under reduce (`site.css:24-29`) is lower specificity than the scoped selector, so **creator infinite animations likely play for reduced-motion users and without a pause button** (WCAG 2.2.2/2.3.3). **U (needs browser check)**.
- Site scope: `body{color:red}` → `[data-site-style=…]{color:red}` (correctly mapped to page root).

**Who may use it:** no plan/role/entitlement gate found (grep of `app/src/lib` for plan/paid near custom style: none). Viewer role is read-only (`readOnly` disables panel). **V** (absence) — any editor on any plan.

**Persistence/publish:** page CSS saved only if ≤MAX_SITE_CSS and non-empty (`design.ts:505-509`); drawn only when it has **zero** issues (`fitsStyle`, `design.ts:1927`) and Publish lists problems (`app/src/lib/publish.ts:90`). Section CSS problems make the block report problems (`app/src/lib/blocks.ts:867-877, 1459-1470`); `sectionStyle` passes CSS only when `block.missing` is empty (`app/src/components/page-blocks.tsx:382-387`); `CreatorPage` passes `sectionCss` to CreatorTheme (`app/src/components/creator-page.tsx:81`). Inspired looks and example starts strip `customCss` (`inspired-look.ts:10`, `example-start.ts:98`). **V**

**CSP on levuche.page** (`app/sites/src/visitor.ts:64-82`): `default-src 'none'; connect-src 'self'; style-src 'unsafe-inline'; img-src https: data:; media-src https:; object-src/frame-src <12 player origins>; base-uri 'none'; form-action 'self'; frame-ancestors 'none'`, plus `font-src <app origin>` (:95-103). **No `script-src` ⇒ no JS at all**. Inline styles allowed (required by inline theme vars). Even if `url()` slipped through, img-src https: would allow tracking pixels — the sanitiser is the only guard for that. **V**

**Custom icons (`cleanOwnIcon`, `ui/src/system/own-icon.ts`):** custom XML reader (no DOMParser), upload ≤200,000 chars, cleaned ≤8,000 chars, ≤64 shapes, ≤2,000 elements, depth ≤32 (:19-31); refuses scripts, handlers, doctype, external refs, `<use>`, text, images, nested svg, non-px units; rebuilds only path/circle/ellipse/rect/line/polyline/polygon with numeric attrs, colours → `currentColor` (:1-15, :47-72). Rendered with `createElement`, not innerHTML (`ui/src/atoms/own-icon.tsx:27-50`), re-cleaned on draw. Strong. Tests exist (`ui/e2e/own-icon.spec.ts`, 12 tests) — **not run** (Playwright webServer timed out in this environment).

**Arbitrary JS:** none possible on live pages (CSP + no client bundle). **Custom class names:** not supported; CSS targets stable `[data-part='…']` hooks (223 occurrences in organisms; documented to agents in `draft-tools.ts:511`). **V**

Other `dangerouslySetInnerHTML`: background video markup built from escaped attributes (`ui/src/system/background-motion.tsx:104-113`). **V**

---

## 5. Grid / tile layout

- `GRID_COLUMNS = 10` on every screen (`ui/src/system/grid.ts:15`); screens phone/tablet/desktop (:18); breakpoints **container** 0/42/56rem (:29-33) implemented as `@2xl:`/`@4xl:` container variants (`ui/src/templates/site-grid.tsx:36-39`); row 3rem, gap 1rem (grid.ts:36-37).
- Layout item `{i,x,y,w,h}` per screen (grid.ts:50-63) — react-grid-layout-compatible shape; `PageLayouts` partial per screen, missing → `defaultLayout`; saved layouts pass `fitLayout`.
- Placement: each block gets `--grid-{p,t,d}-{col,row}` inline vars (`site-grid.tsx:41-50`), grid `grid-cols-10`, `[reading-flow:grid-rows]` (:150-157). Rows: `auto` (content height) or `even` (square-ish tiles, `data-rows='even'`) (:82-83, :149). Sticky side column on tablet+ (:168).
- Block kinds and min/max rem sizes: `BLOCK_SIZES` (grid.ts:~110-121), 10 kinds; per-block overrides via `blockGridSize`.
- Tile polish CSS for even rows (profile picture grows, QR grows, picture fills) `tokens.css:126-205`.
- **Editor:** drag-and-drop + resize implemented natively (pointer events, no DnD library; app/package.json has none): `app/src/app/(app)/sites/[workspaceId]/edit/arrange-board.tsx` (597 lines) — drag to move, corner to resize, arrow keys (+Shift resize), size buttons small/wide/tall/large, undo/start over/profile on top, per-screen (:52-60, :160-175, :198-317, :368, :456-492); only when frame = "Profile beside the rest" (`design-panel.tsx:921-950`). **V** (not run)
- **Breakpoint inconsistency:** SiteGrid container 42/56rem; item layouts container `site-screen` 40/64rem (`item-layout.ts:39`, `tokens.css:2984-3001`); `hideOn` **viewport** 48/64rem (`look.ts:335-339`); page width tokens viewport 48rem (`tokens.css:409`). A block can be "tablet" for one feature and "phone" for another at the same width; `hideOn` also ignores the editor's preview width (viewport-based). **V**

---

## 6. Motion

Keyframes in `ui/src/tokens.css`: block/page drift (:1582, :1590), live pulse/ping/status ring (:1681-1693), drift (:1703), fade/rise/scale (:1723-1734), page fade/rise/item-rise/stagger (:1928-1946), marquee (:2247), wiggle/shine/glint/twinkle/float/pulse/shimmer/turn (:2406-2471), overlay sheet/popup (:2876-2881).

- **Entrance (page):** none/fade/rise/stagger, trigger open/scroll; scroll uses `animation-timeline: view()` under `@supports` (:1741-1830, :1889). Per block `motion` fade/rise/scale/still (:1712-1720) and `itemEntrance` one-by-one.
- **Hover/tap:** lift/tint/zoom/glow/none + press, variable-driven (:1995-2070, :2077-2150), transitions only under `prefers-reduced-motion: no-preference` (:2134).
- **Loops:** `effect` float/pulse/shimmer (<5s, finite) and tilt (needs `useBlockEffects` JS → no-op on live pages, `system/effects.ts:1-10`); `attention` shine/wiggle few plays, one section per page.
- **Endless movers:** rule "Exactly 3 endless movers today" (`ui/.claude/skills/ui-blocks/SKILL.md:111-113`) = TextStrip marquee (`organisms/text-strip.tsx:146`), LogoStrip marquee (`molecules/logo-marquee.tsx:72`), WordRing turn (`molecules/word-ring.tsx:83`), each `motion-safe:` + pause on hover/focus + `MotionToggle`. But there are more infinite movers: drifting backgrounds `30s … infinite alternate` (`tokens.css:1600-1603`) and background video loops, both with `BackgroundPause` (`system/background-motion.tsx`), plus Carousel JS autoplay with MotionToggle (`organisms/carousel.tsx:69,133,349`; inert on live pages). No test enforces the count (grep). The "3" is stale/narrow. **V**
- **MotionToggle** (`ui/src/molecules/motion-toggle.tsx`): button when hydrated; on script-less pages a CSS checkbox (`data-css-switch`) that pauses via `group-has-[…:checked]/motion:` (:12-55). Hidden under reduced motion. No-script pages also cap ring motion to 4.5s (`motion.ts:NO_SCRIPT_MOTION_SECONDS`). Minimum loop period 5s (`MIN_MOTION_SECONDS`).
- **Reduced motion:** almost every animation is inside `@media (prefers-reduced-motion: no-preference)` or `motion-safe:`; explicit `reduce` overrides (:1330, :1640, :2062, :2801); `prefers-reduced-data` stops drift (:1645); live sites add a global kill switch (`app/sites/src/site.css:24-29`). Gap: creator custom CSS animations (§4).
- Tests present: `ui/e2e/motion.spec.ts`, `hover-motion.spec.ts`, `background-motion.spec.ts`, `attention.spec.ts`, `sheet-motion.spec.ts` (not run).

---

## 7. Accessibility in tokens

- **Contrast:** `contrastIssues(theme)` checks AA pairs (4.5 text, 3 controls) in both schemes, composites alpha over page, suggests nearest passing colour (`ui/src/system/contrast.ts:91-92, 176-233`); `fixContrast` (:273), `sectionContrastIssues` (:235), `backgroundIssues`/`pageBackgroundIssues` (:669, :801), name/highlight/heading colour checks (:881-951), surface ink (:972-1001). Looks tested to pass (`looks.ts:6-9`, `e2e/looks.spec.ts`, `e2e/contrast.spec.ts`). Publish surfaces them (`app/src/lib/publish.ts:80-90`). Accent auto-shifted to read, with an "Keep it as picked" escape (`design-panel.tsx:329-365`). Field borders forced to ≥3:1 via `color-mix` 60% (`tokens.css:466-477`). Strong.
- **Focus ring:** no `--site-focus` token. Linked cards: `outline: 2px solid var(--site-page-text)` (`tokens.css:2207-2211`, base layer); some atoms `focus-visible:outline-site-button` (6 uses). Everything else on levuche.page falls to `:focus-visible { outline: 2px solid var(--lv-primary) }` (`app/sites/src/site.css:30-33`) and kit's `3px var(--lv-focus)`. Sites' `<html>` has no `data-lv` (`render.tsx:179`), so `--lv-primary` = navy `#24257a`. **Computed contrast of that ring: 1.45:1 on the default dark page `#0f1020`, 1.46 on Night look, 1.53 on Bold dark** (WCAG 2.4.13/1.4.11 want ≥3:1) — fails on every dark creator page for elements without their own ring. **R** (computation) / **U** (which elements fall through, needs browser pass).
- **Tap size:** `--levuche-control` 44px (48 coarse), md 48/52, lg 52/56 (`tokens.css:399-413`); button-style min height 44 (`button-style.ts:59`); MotionToggle `size-control`. Chips/grid "chip" kind min 3.5rem wide/3rem tall (grid.ts BLOCK_SIZES) — OK. **V**
- Text sizes ≥10px allowed in titleStyle (`text-style.ts:41`) — below the design system's own "nothing under 12px" rule (design-system SKILL:42). Minor.

---

## 8. Assessment

### Strengths

- A real, coherent **variable-driven theming engine**: tones swap `--site-*` inside blocks; every creator choice is a data attribute or inline var, so blocks stay RSC/no-JS and printable to static HTML.
- **Safety-first design**: `isSafeColor`, safe fonts, `cleanOwnIcon`, a genuine CSS re-writer with scoping, a no-script CSP, contrast auto-fix, WCAG 2.2.2 pause logic. This is well beyond typical link-in-bio builders.
- Rich visual vocabulary already present: 6 looks × light/dark/auto, 8 tones, glass/raised/outline cards, gradients, 7 patterns, layered backgrounds with glows, picture fades/blur, background video, edge shapes, badges, status dots, entrance/scroll animations, hover set, attention, marquees, word ring, bento-style 10-column per-device grid with even-row tiles and drag/resize editor.
- Components are token-clean (≈0 raw colours, 0 arbitrary font sizes/shadows).
- Settings are schema-driven (`LOOK_SETTINGS`, JSON schema for agents), which is the right substrate for a marketplace.

### Inconsistencies / debt

1. Three breakpoint systems (grid 42/56 container, items 40/64 container, hideOn 48/64 viewport).
2. Token source of truth is split: `design/tokens` only covers palettes; creator page scale lives in a 3,585-line hand-written `tokens.css`; kit and ui duplicate control tokens; version labels disagree; no sync test.
3. No tokens for motion durations/easing, shadows (Tailwind defaults, untinted), border widths, z-index, or focus on creator pages.
4. Focus ring on creator pages uses Levuche navy → fails on dark themes.
5. ui features not exposed in editor: block `colors`/`darkColors`/`font`/`effect`; full palette editing; `cards` style choice outside looks.
6. Custom CSS can move the section itself (position/z-index/transform), inject `content:` text, and run infinite animations ignoring reduced motion; no plan gate.
7. "Exactly 3 endless movers" rule is stale vs drift/video/carousel.
8. Font src: ui accepts any https; CSP accepts only app origin.

### Gaps vs a modern tile-based (bento) creator builder

- **Per-device controls** beyond layout: no per-device spacing, type, visibility on grid pages, or prop overrides.
- **Free colour gradients**: gradients limited to theme slots (good for safety/contrast, limiting for expressive bento tiles); no mesh/noise gradients beyond "grain"/layers.
- **Per-tile styling on the grid**: tiles inherit block look; no tile-level aspect lock, corner-per-tile presets beyond block radius, or tile "fill"/"bleed" modes as first-class choices (some CSS in tokens.css:126-205).
- **Textures/media frames**: grain exists; no paper/noise image textures, device frames, or sticker/overlap layering (positioning only via custom CSS).
- **Typography**: no line-height, measure, or fluid/clamp type scale; only 3 page text sizes; web-font catalogue absent (system stacks only — good for perf/privacy, weaker for brand expression).
- **Theme marketplace primitives**: looks are code constants (`SITE_LOOKS`), not data; style presets are per-page only (`style-presets.ts`, max 40), not shareable packs.

### Recommendation: extend, don't replace

Keep the existing `--site-*` + data-attribute engine; it is the right architecture (static HTML, no JS, safe). Add a **thin central token layer** rather than a new system:

1. Make `design/tokens` (or a JSON in ui) the source for creator-page **scales** (radius, shadow, motion, focus, breakpoints), generate `tokens.css` `:root`/`@theme` sections, and add a CI diff test across design/kit/ui.
2. Add `--site-focus` (derived from `--site-text` / accent with contrast check) and `--site-shadow-*` tinted by theme; `--site-duration-*`.
3. Unify breakpoints to one container-based set (`site-screen` container on `[data-site]`) and move `hideOn` to it.
4. Move `SITE_LOOKS` to data (versioned JSON "design packs" = `SiteTheme` + `sectionDefaults` + optional page CSS), validated by `contrastIssues` and `customStyleIssues` — this is the marketplace unit.
5. Harden custom CSS: either emit an unlayered guard after creator CSS that pins `[data-section-style]{position:relative !important; isolation:isolate !important}` (and clips `overflow` or refuses `z-index`/`transform`/`inset` on `&` self-selectors in section scope), or have the re-writer refuse those properties on the section itself; wrap emitted creator `animation`/`transition` rules in `@media (prefers-reduced-motion: no-preference)` or refuse `infinite`; consider refusing `content` strings that look like URLs/domains.

### Mapping design "directions" onto existing looks

| Direction       | Existing basis                                                         | What's missing → new preset content                                                                                                                                                         |
| --------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Minimal**     | `clean` (outline cards, soft corners, pill, sans, lift)                | Pure preset: `cards:'flat'`, larger `sectionGap`, `entrance:'fade'`, `hover:'tint'`, Swiss font. No engine work.                                                                            |
| **Editorial**   | `paper` (flat, square, serif, hover none)                              | Needs line-height/measure tokens and a display-serif heading stack (e.g. `fashion`/`elegant` in SITE_FONTS) + `highlightFont`; mostly preset.                                               |
| **Bento**       | No look; engine = `frame:'beside'` + `rows:'even'` + `cards:'raised'   | 'glass'` + round corners + SiteGrid arrangements                                                                                                                                            | New preset type that also carries **default grid layouts per screen** (looks today carry no layout). Needs per-tile options and one breakpoint system. |
| **Bold**        | `bold` (black/white, square, one loud colour, outline)                 | Preset + optional heavy font (`heavy`), `tone:'band'` section defaults, attention `wiggle`.                                                                                                 |
| **Commerce**    | none; `soft`/`clean` closest; button-style, badges, price styles exist | Preset with `sectionDefaults` (button style, badge style, raised cards), `buttonShape:'rounded'`, strong accent; benefits from item layouts grid/carousel defaults for store/offers blocks. |
| (Dark/creative) | `night` (glass + violet glow), `terminal` (mono, green)                | Keep as-is.                                                                                                                                                                                 |

So 3 of 5 directions are expressible today as new `SITE_LOOKS` entries; **Bento** and **Commerce** need a richer preset container (theme + sectionDefaults + per-type style presets + default layouts) — the same container a marketplace "design pack" needs.

---

---

## 9. Observed on a real page (shared showcase, 390 px and 1440 px)

| Finding                                                                                                               | Cause                                                                                                                                                                                                                      | Fix                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| --------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Words split mid-word in two-up item cards at 390 px: "Instagra\|m", "Busine\|ss", "Profil\|e". Cells are 158 px wide. | `[data-block] { overflow-wrap: anywhere }` in `@layer base` (`ui/src/tokens.css:2475-2486`). `anywhere` also lowers the **min-content** width, so grids and flex items shrink below a word's width instead of overflowing. | Use `overflow-wrap: break-word` as the default. It breaks only words that would otherwise overflow, and min-content stays word-sized. Keep `anywhere` for addresses and emails (the `[overflow-wrap:anywhere]` spans in `checkout.tsx` and `event-card.tsx` already do this). Also give item layouts a **minimum item width**, so 2-up falls back to 1-up below about 180 px. Guard it with a "longest word" story at 320 px (the `levuche-new-section` "Words" scenario). |
| Tiles in a desktop row stretch to the tallest tile. The profile and Instagram cards show large empty areas.           | `auto` rows                                                                                                                                                                                                                | Offer "fit content" alignment per tile (`align-self:start`) or per-tile height presets. "Even rows" exists, but only page-wide.                                                                                                                                                                                                                                                                                                                                            |
| Reel thumbnails crop away their own text at the top                                                                   | No focal point set; the editor has no control for it                                                                                                                                                                       | Add the focal-point control in the picture field. ui already supports it (`ui/src/system/image.ts:43-93`).                                                                                                                                                                                                                                                                                                                                                                 |
| The look is coherent, with good hierarchy                                                                             | —                                                                                                                                                                                                                          | The accent band card, highlight italics and badge chips work well. Section headings are consistent.                                                                                                                                                                                                                                                                                                                                                                        |

## 10. Proposed design system: extend, don't replace

The current engine is the right foundation. Creator choices become CSS variables and `data-*` attributes, it renders to static HTML, it needs no script, and colours are contrast-checked. A rewrite would throw away the no-script and safety guarantees. The proposal adds a thin token pipeline and turns looks into data.

### 10.1 Tokens

| Token group                  | Today                                                                                       | Proposal                                                                                                                       | Migration                                                          |
| ---------------------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------ |
| Colour (`--site-*` 15 slots) | Good. In design/tokens and ui, synced by hand.                                              | Keep. Add a **sync test** in CI that diffs `design/tokens/levuche-tokens.css` against `ui/src/tokens.css`.                     | No visual change                                                   |
| Focus                        | None on creator pages. The ring falls back to navy `--lv-primary`, at 1.45:1 on dark pages. | `--site-focus`, derived from `--site-text` (or the accent when that passes 3:1), and used by `app/sites/src/site.css:30-33`.   | Visible change on dark pages only, and it is a fix                 |
| Shadow                       | Tailwind `shadow-sm/md/lg`, untinted                                                        | `--site-shadow-{sm,md,lg}`, tinted from `--site-text` with alpha, defaulting to today's values                                 | Byte-identical defaults                                            |
| Motion                       | Hard-coded 0.15–0.6 s per rule                                                              | `--site-duration-{fast,base,slow}` and `--site-ease-*` from the design tokens (120/180/240 ms exist for the app)               | Same values first                                                  |
| Breakpoints                  | Three systems: 42/56 rem container, 40/64 rem container, 48/64 rem viewport                 | **One** container-based set on `[data-site]`. Move `hideOn` to container queries, so the editor preview width is honoured too. | Changes `hideOn` between 48 and 56 rem. Needs an "old pages" note. |
| Border widths, z-index       | Hard-coded                                                                                  | `--site-line-width` (1/2 px); internal z-scale for badge, overlay and sheet                                                    | No change                                                          |
| Type                         | 3 page sizes; no line-height or measure tokens                                              | `--site-leading-{tight,normal,loose}` and `--site-measure` (max 65ch for text blocks), as look settings                        | Defaults equal today                                               |

Make `design/tokens` (or a JSON file in ui) the **source** for the scales, and generate the `:root` and `@theme inline` parts of `tokens.css` from it. Then the version labels (v2.1, v1.1, v2.0) can't drift.

### 10.2 Harden custom CSS

This is a security fix. It belongs in P0 of the roadmap. Fix it in `ui/src/system/custom-style.ts` and `ui/src/tokens.css`:

1. **Self rules.** In section scope, refuse `position`, `inset`, `top/right/bottom/left`, `z-index`, `transform`, `translate`, `scale` and `rotate` when the subject is `&` (the section itself). Children may keep them.
2. **Containment.** Emit an unlayered guard _after_ creator CSS:

   ```css
   [data-section-style] {
     position: relative !important;
     isolation: isolate !important;
     contain: paint;
   }
   ```

   `contain: paint` also clips children that try to paint outside the section. Check the badge and tag `edge` placements first: they deliberately overhang the section (`ui/src/system/placement.ts`).

3. **Motion.** Wrap every emitted `animation` and `transition` in `@media (prefers-reduced-motion: no-preference)`, or refuse `infinite`. Creator CSS must not beat the reduced-motion kill switch, and it must not loop with no pause control (WCAG 2.2.2).
4. **Injected text.** Refuse, or warn on, `content:` strings longer than a few characters or containing a domain or `@`. Moderation reads the DOM, not generated content.
5. **Tests.** Add Playwright specs that render each escape on a real page and assert the section's box stays inside its slot.

### 10.3 Looks become data: "design packs"

`SITE_LOOKS` is 6 code constants (`ui/src/system/looks.ts:17-24`). Style presets are per page (`app/src/lib/style-presets.ts`, max 40). Example themes are 22 constants. Unify them into one versioned format:

```ts
type DesignPack = {
  id: string;
  version: number;
  name: string;
  author: string;
  licence: string;
  theme: SiteTheme; // light + dark, already validated by readDesign
  sectionDefaults?: SectionDefaults; // PAGE_SECTION_DEFAULT_SETTINGS
  presets?: Record<BlockType, BlockLook>; // per-section-type look
  layouts?: Partial<PageLayouts>; // optional default grid
  pageCss?: string; // must pass customStyleIssues
};
```

Validate every pack in CI with `contrastIssues` (both schemes), `customStyleIssues` and `exampleIssues` against the sample page. Applying a pack is the existing `applyExample(…, 'look')` path generalised, so content is never touched.

### 10.4 Expose what exists before adding properties

Prefer coherent presets over new single CSS properties. Before adding any new property, expose the ui features the editor hides:

- block `colors` and `darkColors` (own colours per section);
- block `font`;
- `effect`: float, pulse and shimmer. `tilt` needs script, so it is a no-op on live pages; leave it hidden.
- the picture focal point;
- `cards` style (flat, outline, raised, glass) outside looks;
- the full palette (surface, text, border, band, link) behind an "All colours" disclosure. `contrastIssues` already guards each pair.

## 11. Design directions: where each one lives

| Direction               | Recommendation                                                                                                                                                                                                                                             | Why                                                                                                                       |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| **Minimal Creator**     | A **native look** (a new `SITE_LOOKS` entry). `clean` is close: add a variant with thinner lines, `shadow:none` and more section gap.                                                                                                                      | Expressible with today's tokens.                                                                                          |
| **Editorial Portfolio** | A **design pack** (look + section defaults + grid layouts) plus a **template collection**. Needs `displayFont` sizes, a `--site-measure` token, large `section-heading` sizes and image-led `image-grid` masonry defaults.                                 | Asymmetric magazine grids are layouts, not colours.                                                                       |
| **Modern Bento**        | A **design pack** with default **grid layouts**, even rows, a 24 px radius, `cards: raised` or `glass`, and tile presets. It also needs per-tile height alignment (§9) and real thumbnails in the picker.                                                  | The grid engine exists (10 columns, per screen); the presets don't.                                                       |
| **Bold Creator**        | A **native look**. `bold` exists. Add "Bold accent band" section defaults (`tone: band`, heavy display font, `attention: wiggle` on one CTA).                                                                                                              | Already 80% there.                                                                                                        |
| **Commerce Focused**    | A **template collection**, plus **component variants** of `featured-pack`, `collection` and `pricing-table` (offer `pricing-table`, `service-card` and `course-card`, which exist in ui). Trust strip defaults: `stats-row`, `testimonials`, `logo-strip`. | Selling blocks and checkout are gated by the selling module (#340). Keep the visual pack separate from enabling checkout. |

The rule: a **look** sets colours, fonts, radius and surfaces. A **design pack** is a look plus section defaults, presets and an optional layout. A **template** is a design pack plus sample content and a structure. All three should validate through the same checks.
