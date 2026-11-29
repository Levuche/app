---
name: levuche-design-system
description: Levuche's design tokens and components - the two token families (--lv-* product, --site-* creator pages), every colour value light and dark, type, spacing, radii, focus, motion, control sizes, the app's sizing presets, kit and ui presets, buttons, inputs, badges, icons, accessibility rules, and how a token change travels from design to kit/ui to the apps. Use before styling any screen, adding a colour, size or component, building dashboard or editor layout, or changing a token.
---

# Levuche design system

> Shared skill. Canonical copy: `Levuche/design`
> `.claude/skills/levuche-design-system/`. Change it there too (see
> `levuche-skills`).

## Where things live

| What                              | Where                                                                      |
| --------------------------------- | -------------------------------------------------------------------------- |
| Token source (v1.1)               | `design/tokens/levuche-tokens.css` (version in line 1)                     |
| Type, spacing, radius, components | `design/canvas/Brand.dc.html`, `Atoms.dc.html` (boards)                    |
| Content length limits             | `design/canvas/Templates.dc.html`                                          |
| Product theme for apps (`--lv-*`) | `kit/src/theme.css` → `@levuche/kit/theme.css`                             |
| Creator page tokens (`--site-*`)  | `ui/src/tokens.css` → `@levuche/ui/tokens.css`                             |
| App sizing presets                | `app/src/app/globals.css` `@theme`                                         |
| Website components (shadcn)       | `website/src/components/ui/`, gallery at `/ui`                             |
| App buttons, icon buttons, icons  | `app/src/lib/button.ts`, `src/components/icon-button.tsx`, `app-icons.tsx` |

## Two token families, never mixed

- `--lv-*` is Levuche's own product: levuche.com, the app, the editor
  chrome. Dark mode is `[data-lv='dark']` on `<html>` (next-themes
  `attribute="data-lv"`), Tailwind `dark:` follows it.
- `--site-*` is a creator's page (levuche.page, previews in the app). Set by
  `<CreatorTheme>` as `[data-site='light'|'dark']`; every creator overrides
  the colours.
- The one allowed nesting: the editor (`--lv-*`) shows a `data-site`
  preview. `BlockFrame` (editor chrome inside the preview) uses `--lv-*`.
- In code use the Tailwind names (`bg-lv-card`, `text-lv-text-2`,
  `border-lv-border`, `bg-site-surface`), never hex.

## `--lv-*` colours (light / dark)

| Token                            | Light                             | Dark                              | Use                                        |
| -------------------------------- | --------------------------------- | --------------------------------- | ------------------------------------------ |
| `bg`                             | `#FFFFFF`                         | `#0D0E26`                         | page                                       |
| `surface` / `surface-2`          | `#F6F7FD` / `#EEF0FB`             | `#14153A` / `#1C1E4A`             | bands, skeletons                           |
| `card`                           | `#FFFFFF`                         | `#181A42`                         | cards                                      |
| `border`                         | `#DDE0F3`                         | `#2C2E63`                         | lines, 2px card and input borders          |
| `text` / `text-2` / `text-3`     | `#14154A` / `#3A3B5C` / `#5B5D7E` | `#F1F2FC` / `#C9CBF2` / `#A3A6D6` | text levels                                |
| `link`                           | `#24257A`                         | `#FFCB66`                         | links                                      |
| `brand` / `brand-2`              | `#24257A` / `#33358F`             | same                              | logo, brand bands (**not** dark-mode text) |
| `accent` / `on-accent`           | `#FFB627` / `#24257A`             | `#FFB627` / `#14154A`             | highlights                                 |
| `accent-soft` / `on-accent-soft` | `#FFF4DC` / `#6B4A00`             | `#3A2C08` / `#FFD27A`             | draft badge, notes                         |
| `primary` / `on-primary`         | `#24257A` / `#FFFFFF`             | `#FFB627` / `#14154A`             | main action                                |
| `success-bg` / `success`         | `#E3F5EA` / `#1C6B3A`             | `#0F3320` / `#8FE0B0`             | live badge                                 |
| `danger` / `danger-border`       | `#9B1C1C` / `#F3D3D3`             | `#FF9B9B` / `#5A2626`             | errors, delete                             |
| `canvas`                         | `#E9EBF7`                         | `#090A1C`                         | editor backdrop                            |
| `shadow`                         | `0 20px 50px rgba(20,21,74,.16)`  | `rgba(0,0,0,.45)`                 | raised panels                              |

Kit also maps these to shadcn names (`--background`, `--primary`, …) so
shadcn components follow the theme.

## `--site-*` (creator pages)

`bg, surface, surface-2, border, text, text-2, link, accent, on-accent,
band, on-band, notice, on-notice, danger, danger-bg`, plus ui's shape vars
(`--site-radius`, `--site-button-radius`, `--site-font`) and derived ones
(`--site-button`, `--site-field`). Block look (tone, size, radius, hover,
cards) is in the ui repo's `ui-blocks` skill. A theme only accepts plain
colour values (`isSafeColor`); `fixContrast(theme)` repairs a creator's
choice.

## Type

- Design boards: Display 56/700, H1 36, H2 24, H3 19, Body 17 (line-height
  1.6), Label 14/600, Caption 13, Control 15/600-700, Badge 13/600. (The
  Brand board's "Title 22" disagrees with Atoms' H2 24/H3 19; Atoms wins.)
- **levuche.com** uses kit's page scale: `text-display` clamp(34-48),
  `text-h1` clamp(30-40), `text-h2` clamp(26-36), `text-h3` 20, `text-h4`
  18, `text-lead`, `text-body` 16, `text-ui` 15, `text-caption` 13,
  `text-price` 40, `text-logo` 22.
- **The app** is a tool and uses a smaller product scale (app#62):

| Utility         | Value               | Use                                   |
| --------------- | ------------------- | ------------------------------------- |
| `text-title`    | 20px/1.25, 700      | a screen's h1                         |
| `text-title-lg` | clamp(24-28px), 700 | a step on its own (sign in, 404, new) |
| `text-section`  | 17px/1.3, 700       | h2 inside a screen, editor panels     |
| `text-item`     | 15px/1.4, 700       | card or list item title               |
| `text-copy`     | 15px/1.6            | running text                          |
| `py-page`       | clamp(20-32px)      | above/below a screen                  |
| `p-box`         | 16px                | inside a card                         |
| `rounded-box`   | 14px                | card corners                          |

Keep these app preset names **out of `cn()`** (kit's tailwind-merge
doesn't know them and may drop them); put them in plain `className`
strings. A creator page drawn inside the app goes back to `text-base`.

## Space, size, shape

- 4 px grid: 8, 12, 16, 24, 32, 48, 64, 96. Gutter `px-gutter`
  clamp(16-32px).
- Containers (kit): `max-w-layout` 1240, `max-w-article` 820, `max-w-form`
  520, `max-w-narrow` 440, `max-w-measure` 68ch. `max-w-site` is the
  creator column (ui); don't reuse it for product screens.
- Radii: 12 inputs and icon buttons, 20 cards (`rounded-card`), 28 hero,
  999 buttons and badges; kit also has `rounded-tile` 10, `rounded-panel` 24.
- Controls (kit and ui share the names, change both together):
  `min-h-control` 40 px mouse / 44 touch, `control-md` 44/48,
  `control-lg` 48/52.
- Devices: phone 390, tablet 834 (editor uses 820), desktop 1440 (editor
  preview 1200).

## Components (Atoms board)

- Buttons: pill, min-height 44, 15 px. Primary `--lv-primary`/`on-primary`
  700; Accent; Secondary 2px border, `--lv-link` text; Destructive 2px
  `danger-border` + `danger` text. App: `buttonClasses('primary'|'outline'|
'quiet'|'danger')`. Website: shadcn `Button` variants `default, accent,
outline, destructive, ghost, link`, `loading` prop.
- Icon button 44×44, radius 12, **must** have an accessible name (`label`
  in the app's `IconButton`, which also shows a tooltip on hover/focus).
- Inputs, selects, textareas: min-height 48, 2px border, radius 12, 15 px,
  16 px on touch (no iOS zoom).
- Checkbox/radio 22×22, `accent-color: var(--lv-primary)`, row ≥44.
- Badges 13/600, pill: Live = success, Draft = accent-soft, Failed = danger
  outline.
- Icons 24 px box, 2 px stroke, `currentColor`, round caps; next to words or
  inside a named control.
- Skeletons `surface-2`, `aria-hidden`.
- Card in the app: `bg-lv-card border-lv-border rounded-box p-box border-2`.

## Focus, motion, accessibility

- Focus ring: `outline: 3px solid var(--lv-accent)`, offset 3px. Inputs on
  focus: 2px `--lv-primary` border plus a 3px `--lv-accent-soft` ring.
- Motion: fade up 240 ms ease-out; nothing moves under
  `prefers-reduced-motion`. Hover lift shadow is hard-coded on Atoms
  (`0 6px 16px rgba(20,21,74,.28)`), not a token.
- Every screen ships light **and** dark. Touch targets ≥44 px. WCAG 2.2 AA
  contrast. Semantic HTML: `role="status"`/`alert`, `aria-invalid`,
  `aria-describedby`, labels, `aria-pressed` toggles.
- Never white on amber. Never `--lv-brand` as text on dark.

## Changing a token (the flow)

1. `design`: edit `tokens/levuche-tokens.css`, bump the version line, update
   README's version mention and any board that lists token names. The
   boards load the stylesheet from a canvas blob id; a hand edit leaves
   boards on the old blob (fine; say so in the PR).
2. Same change in `kit/src/theme.css` (`--lv-*`) or `ui/src/tokens.css`
   (`--site-*`), with a CHANGELOG line under Unreleased. Kit's tests check
   light and dark carry the same tokens and every token is mapped. Kit's
   `theme.css` header and its README also name the token version; bump
   both.
3. Release kit/ui (`levuche-release`), then bump the tag in app and website.
4. Presets that aren't tokens (type scale, spacing names, control sizes)
   live in kit and ui; keep `cn.ts` in both repos in step when you add one.

## Pitfalls

- Check the colour table before adding a token: `success`, `success-bg`
  and the other states already exist.
- tailwind-merge must know custom utilities (kit and ui `cn.ts`), or
  `text-h1 text-lv-text-2` drops the colour.
- In CSS, use `var(--levuche-control)` (and `-md`, `-lg`), not
  `var(--spacing-control)`: kit defines the `--spacing-*` names in
  `@theme inline`, which Tailwind inlines into its utilities and never
  outputs as variables.
- Opacity on text fails contrast on strong tones; use the full "on" colour.
- Draw previews at a real device width and scale them down (overview: 390
  px into a 300 px box); drawing at column width wraps words mid-line.
- An `inert` decorative preview still exposes headings to role queries; add
  `aria-hidden` too.

## When you learn something

Add any styling rule, value or trap you discover here in the same PR (see
`levuche-skills`). If kit or ui changes a preset, update this table.
