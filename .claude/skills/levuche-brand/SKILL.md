---
name: levuche-brand
description: The Levuche brand - name and wordmark rules, logo files and how to use them, colours and the amber rule, Sora, voice and copy style, placeholders, ownership lines, favicons, share images, page titles. Use before writing any copy people see, placing a logo, naming the product, adding a favicon or share image, or reviewing a screen for brand.
---

# Levuche brand

> Shared skill. Canonical copy: `Levuche/design` `.claude/skills/levuche-brand/`.
> Change it there too (see `levuche-skills`).

The source of truth is the `Levuche/design` repo: `brand/` (logos, guide,
favicons, social images, fonts, rollout checklist), `tokens/levuche-tokens.css`
and the boards in `canvas/`. Tokens and components are in
`levuche-design-system`.

## Name

- The wordmark is always lowercase: `levuche`. In a sentence write
  **Levuche** (capital L). Never retype the wordmark in another font or in
  capitals; use the SVG.
- Trademarks are unregistered: use **™, never ®** (Levuche™, levuche.com™,
  levuche.page™).
- Never "Levu Che" (the Buildbase org name once showed that on the hosted
  sign-in page; it's a console setting, website issue #21).
- Never name another product, company or site as the source of an idea, in
  copy, issues, PRs, commits or code.
- Buildbase and Stripe belong to their owners. Don't put "Buildbase" in
  anything a creator or visitor reads unless it's a legal or sub-processor
  page; a screen that opens Buildbase's own UI is labelled for what it does
  ("Billing and receipts"), not who runs it.
- Ownership lines (from `brand/rollout-checklist.md`): footer
  "© 2026 Jagodana LLC. Levuche is a product managed by Jagodana LLC." with
  Jagodana LLC linked to jagodana.com. The boards still say "Levuche is a
  Jagodana product."; the checklist wording wins.

## Logo (`brand/logo/`)

| Use                           | File                                                        |
| ----------------------------- | ----------------------------------------------------------- |
| Icon (navy square, amber bag) | `svg/levuche-icon.svg`, `png/levuche-icon-{64..1024}.png`   |
| Full logo on light            | `svg/levuche-logo.svg`, `png/levuche-logo-{320..2560}w.png` |
| Full logo on dark             | `svg/levuche-logo-on-dark.svg`                              |
| Wordmark only                 | `svg/levuche-wordmark.svg`, `-white.svg`                    |
| Glyph without the square      | `svg/levuche-glyph-{navy,white,black}.svg`                  |

- Clear space: at least 1/4 of the icon's height on every side.
- Minimum: icon 24 px (16 px only as a favicon), full logo 120 px wide.
- Navy logo on light backgrounds, on-dark logo on dark ones. Never the navy
  logo on navy, dark or busy photos.
- Don't recolour, stretch, rotate, outline, shadow, or add words inside the
  lockup. Keep the SVGs' embedded metadata; don't hand-edit them.
- Inline logos carry `role="img" aria-label="Levuche"`.
- In the apps the header wordmark is text in Sora: `text-logo text-lv-brand
dark:text-lv-text`.

## Colour (the short version)

Navy `#24257A` is the brand, amber `#FFB627` the accent. Light mode: navy
actions on white. Dark mode: **actions flip to amber** on `#0D0E26`.
**Never white text on amber** (1.75:1). Text on amber is navy. Use tokens,
never these hex values in code (see `levuche-design-system`).

## Type

Sora only for Levuche's own UI: 700 headings, 600 labels, 400 body. Stack
`Sora, 'Helvetica Neue', Arial, sans-serif`; code `ui-monospace, monospace`.
Apps load Sora with `next/font` as `--font-sora` (website keeps local TTFs in
`src/fonts/`). Creator sites may pick their own font (Sora, Fraunces, Inter).
Figures in tables and prices use `tabular-nums`.

## Voice and copy

- Sentence case everywhere: headings, buttons, menu items, titles.
- Plain, short, second person, concrete: "Your link in bio, now a shop.",
  "Live in three steps", "Changes save as you go."
- Errors: what happened, that nothing is lost, and the fix. "Your message
  didn't send. Your text is still here."
- Confirms name the consequence: "Make version 11 live? Version 12 stays in
  history; you can switch back."
- Empty states explain and give one action.
- Curly apostrophes and quotes (’ “ ”) in UI strings; tests match them.
  British spelling in docs and code comments (colour, licence, centre).
  Contractions are fine.
- No jargon in UI: "Sign in", "Get started", "Dashboard", "Publish".
- Technical detail goes to logs, not to the creator.

## Placeholders, never real data

Prices, fees, legal text, contacts, keys, dates and order numbers in
designs and seed content are placeholders in `[BRACKETS]`: `$[PRICE]`,
`[DATE]`, `[SECURITY CONTACT]`. The sample creator is "Desi Origins"
(`desiorigins.levuche.page`). Never put a real person's name, email, order
or key in a board, seed file, test or screenshot; the repos are public.

## Web identity

- Page title pattern `Page name | Levuche` (layout template `%s | Levuche`).
- Theme colour `#24257A`; manifest name "Levuche".
- Favicons and head snippet: `brand/favicon/` (`head-snippet.html`,
  `site.webmanifest`). Share image 1200×630: `brand/social/levuche-og-1200x630.png`;
  the website makes one per page with `scripts/share-images/make.py`.
- Canonicals point at `https://levuche.com/...`; creator pages at their own
  `levuche.page` address. Nothing points at dev, previews or Buildbase.
- Public addresses are `@levuche.com` role addresses; never a person's.

## Pitfalls

- The brand guide and Brand board say tokens v1.0; the token file is v1.1.
  Trust the token file.
- `--lv-brand` stays navy in dark mode: don't use it for text or buttons on
  a dark background, use `--lv-primary`.
- Don't redesign Buildbase's own screens (sign-in, account, billing); link to
  them.

## When you learn something

If you fix, find or decide something about the brand that another agent
could trip on, add it here in the same PR (see `levuche-skills`).
