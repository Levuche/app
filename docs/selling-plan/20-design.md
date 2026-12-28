# 20 Design: looks, colours, sizes, components, fixes

Read 00-master.md first, sections 2.1 to 2.3 (M30 to M100) included; it wins over this file. A phase named here is the latest one: what goes first (Release 1, M94) and what is built only when somebody asks (M96) stands in 70-work. Changed after review rounds 1 and 2 (lists: reviews/f1-20.md, f2-a.md). Written Dec 25, 2026 from the code at app `03861b2`, ui `d2be61f`, website `759b6d0`, design `2f31135`. Every contrast number here was recomputed from `design/tokens/levuche-tokens.css` and `ui/src/tokens.css` with the WCAG 2.2 formula. Nothing here is built yet unless a path says so.

Short paths used below:

| Short | Full |
|---|---|
| `SEL/` | `app/src/app/(app)/sites/[workspaceId]/selling/` |
| `SITE/` | `app/src/app/(app)/sites/[workspaceId]/` |
| `AUI/` | `app/src/components/app-ui/` |
| `DT/` | `app/src/components/data-table/` |

Not seen, so marked INFERRED where used: the source of `@levuche/kit` (no access; its values are read from `design/tokens/levuche-tokens.css`, whose first line says they match), what the BuildBase console holds today for the sign-in page, and any screen in a browser.

## 0. Twelve rules an agent can't break

1. Three looks, never mixed in one box: **Levuche** (`--lv-*`), **creator** (`--site-*`), **not ours** (BuildBase, Stripe: variables only, never rebuilt or restyled with selectors).
2. Dashboard and buyer site use `app-ui`. Everything on a creator's address and on the order page (`levuche.page/order`) uses `@levuche/ui`. `levuche.com/order`, the address in every receipt (M91), draws nothing: it sends on. There is no third set (M27).
3. Token names only (`bg-lv-surface`, `text-site-text-2`). No hex, no Tailwind palette, no `white`, no `black` in class names.
4. Dark mode's main action is amber with navy words. White on amber is 1.75:1: never. `--lv-brand` on dark is 1.35:1: never for words, lines or markers.
5. One primary button on a screen. A red filled button only inside a confirm dialog or on a confirm page.
6. A status is a word in a chip. Colour and icon only help.
7. 44 px to tap on touch, 2 px focus ring, nothing under 12 px, no sideways scroll at 320 px.
8. Buyer pages on `levuche.page` and creators' domains run **no script**. The buyer site has one small file of its own, `/buyer.js`, that only adds comfort (M33, section 1.4): nothing depends on it. Every control on both is a link, a form, or `<details>`, and does its whole job with scripts off. One exception: over a checkout limit one page, always on `levuche.page`, never on a creator's own domain, carries Cloudflare's own check, Turnstile (C38). The line that waiting helps too stands there always, not only without scripts.
9. Money with its currency's decimals when it was paid, refunded, held, earned or is owed: `formatMoney` ("$20.00"). `formatPrice` for a product's price tag only ("$9"). Code in 4.9.
10. Dates "8 December 2026" in sentences and emails, "8 Dec 2026" in tables, lists, rows and chips. Times with the zone's name. Buyer pages: `buyerDate` (4.9), never `policyDate` with a language alone.
11. Status words and colours come from one file (section 2.5). No screen picks a tone itself.
12. A missing part is added to `app-ui` or `@levuche/ui` with a test. Never a one-off in a screen. Which screen draws which part: 4.8.
13. Inside Selling, columns follow the room the content has, never the window's width (4.7).
14. A name typed by a person can be 100 letters. In a chip it goes through `shortName`, in a button the button has `wrap` (4.9, 4.4).
15. No picture of a product on orders, purchase rows or request forms (M85). The words and the seller's picture are enough.

## 1. Which look goes where

### 1.1 Places

| Place | Screens | Look | Component set | Light or dark is chosen by | Phase |
|---|---|---|---|---|---|
| Creator's address, page known. A site with a domain of its own: `/order*`, `/access` and `/account*` stand on `<handle>.levuche.page`, in the site's look, never on that domain (M65) | SB-01 to SB-10, SB-13 | Creator's own | `@levuche/ui` in `CreatorPage` (`app/src/components/creator-page.tsx:47`), `frame="column"` | The creator: light, dark, or auto (the visitor's device) | today |
| Same, site offline, closing or closed: what a buyer still uses | SB-05 to SB-09, SB-13 | Creator's **last published** look | same | same | 1 |
| Same, every other address of that site | SB-11 | `LEVUCHE_PAGE_THEME`: the page is Levuche's word about the site. The site's name in small text, never its pictures, colours or links | same | The visitor's device | 1 |
| Creator's address, no look can be read (the footer is then `LevucheFooter`, 4.3) | SB-05, SB-11, SB-12 | `LEVUCHE_PAGE_THEME` (section 5) | same | The visitor's device | 0 |
| `levuche.page/order` (opened through `levuche.com/order`, M91; the same on `orders.levuche.com` if that is ever needed, 40-infra 12.10) | SB-05, 05a, 05b, 05c, 06, 07 | The seller's last look when the order's site is found, else `LEVUCHE_PAGE_THEME` | same | as the look says | 1 |
| Free address, no page, bad address on `levuche.page` | SB-11, SB-12 | `LEVUCHE_PAGE_THEME` | same | The visitor's device. Today: light only (`app/sites/src/render.tsx:322`) | 1 |
| Join an affiliate program | SB-20 | Creator's | same. The PayPal box stays an `app-ui` card. A light or dark page: `data-lv="light"` or `"dark"` on the box. An `auto` page: no `data-lv` on it, because the server can't know the version and the dashboard's CSS has no `auto` copy; the box then follows the app until phase 2, when it goes (SB-34) | The creator | 1 |
| Stop emails, report a site | SB-14, SB-15 | Levuche | `app-ui` in `PageShell` (`app/src/components/page-shell.tsx`) | The dashboard's choice, else the device | today |
| Dashboard, all selling screens | SS-01 to SS-29 | Levuche | `app-ui`, `data-table` | The person's choice, else the device (1.3) | 1 |
| A creator's page shown inside the dashboard | SS-05, SS-06 | Creator's, inside a `data-site` frame | `@levuche/ui` | The creator | today |
| Buyer site | SB-31 to SB-40 | Levuche | `app-ui`, `data-table` | The person's choice, else the device (1.4) | 2 |
| Hosted sign-in | SB-30 | BuildBase's page in Levuche's name and colour (section 7) | none of ours | Always light, or the device if custom CSS is available | 2 |
| BuildBase screens in the dashboard | parts of SS-11, SS-14, SS-15, account window | BuildBase, our variables (section 6.1) | SDK | Same as the dashboard | 0 |
| Stripe seller screens | SS-02, SS-14, SS-20 | Stripe, our variables (section 6.2) | Stripe | Same as the dashboard | 1 |
| Stripe Checkout | end of SB-01 | The seller's own Stripe branding | Stripe | Stripe | today |
| Emails | all | Levuche shell (section 8) | none | Light only | 1 |

Why the buyer site isn't in a creator's look: it holds many sellers. A seller shows there by name and picture only, never by colour.

### 1.2 How the creator look is applied

- `readDesign(snapshot.theme)` then `designTheme(design)` (`app/src/lib/design.ts:2209`), passed to `CreatorTheme`, which writes `data-site="light|dark|auto"`. `<html>` gets `color-scheme` and the page's colour from `pageRootStyle` (`app/src/lib/design.ts:1379`), so there is no white flash.
- `auto` needs no script: `ui/src/tokens.css` switches in a `prefers-color-scheme` rule.
- Closing or taking a site offline keeps the last look on every page about an order. The last published snapshot stays readable (31-data.md holds the storage rule).

### 1.3 Dashboard: the person chooses

Today the dashboard follows the device only (`app/src/app/layout.tsx:64`: `attribute="data-lv"`, `defaultTheme="system"`), and no control sets it (F21).

| Item | Spec |
|---|---|
| New file | `app/src/components/appearance-choice.tsx`, `'use client'` |
| Drawn as | `SegmentedControl` from `AUI/tabs.tsx`, label "Appearance", options in this order: "Match device" (`system`), "Light" (`light`), "Dark" (`dark`) |
| Reads, writes | `useTheme()` from `next-themes`: `theme`, `setTheme(value)`. Kept in this address's `localStorage` under `theme` |
| Before hydration | Draw all three with none chosen, same size, using `useHydrated` from `AUI/popover.ts`. No layout shift |
| Where | `app/src/components/account-menu.tsx`, after the email line, before "Account", with a 1 px `border-lv-line` under it. Choosing doesn't close the menu |
| Browser bar colour | `app/src/app/layout.tsx` viewport: `themeColor: [{ media: '(prefers-color-scheme: light)', color: '#F6F7FD' }, { media: '(prefers-color-scheme: dark)', color: '#0D0E26' }]`, replacing the fixed `site.themeColor`. When a person forces a theme, `appearance-choice.tsx` sets both `<meta name="theme-color">` contents to that theme's canvas |
| Test | `app/e2e/appearance.spec.ts`: choose Dark on a light device, reload, `html[data-lv="dark"]` before first paint; back to Match device removes the effect |

### 1.4 Buyer site: a cookie for the theme, and one optional script

| Item | Spec |
|---|---|
| Cookie | `__Host-levuche_theme`, value `light` or `dark`; `Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=31536000`. Missing means the device. It names no one, so it needs no consent |
| Drawn | The Worker writes `<html lang="en" data-lv="{light\|dark\|auto}">`. `auto` when the cookie is missing or holds anything else |
| Changed | On SB-35: a form that posts to `/account/appearance` with `appearance=auto\|light\|dark`: a `<fieldset>` "Appearance" with three `Radio` (Match device, Light, Dark) and a `secondary` button "Save". The answer is `303` to `/account#appearance`. `auto` deletes the cookie. The same Origin check as every other change |
| How the Worker gets its files | `build-css.mjs` also copies `src/buyer.js` to `generated/buyer.js.txt`. `app/buyer/src/assets.ts` imports that text, the CSS, `site.webmanifest` and the pictures, and answers each with its own type (4.2; the bundler rules stand in 40-infra 3.1) |
| CSS for `auto` | Kit's dark values hang on `[data-lv='dark']` only, so the buyer build adds an `auto` copy (section 4.2) |
| Browser bar | The two `theme-color` tags of 1.3 for `auto`; one tag for a choice |
| Not shared | The dashboard and buyer site each keep their own choice. That's accepted |
| The one script (M33) | `app/buyer/src/buyer.js`, under 3 KB, served as `/buyer.js`, loaded with `<script src="/buyer.js?v={build}" defer>`. It copies a link, shows a code box, writes "Working…" on a pressed button and shows the offline line. A control that only works with it is hidden until the script sets `data-js` on `<html>`. It holds no data, keeps nothing, calls no address |
| Content-Security-Policy | `script-src 'self'` and `manifest-src 'self'`, no inline script, no other host. The whole header stands in 40-infra 3.6, and only there |

### 1.5 Rules for each place in dark

| Place | Must hold |
|---|---|
| Creator `auto` | Both versions pass `contrastIssues` (`ui/src/system/contrast.ts:175`). Tested with one light, one dark, one auto creator (F22) |
| Levuche dark | Amber is the action and the selected marker. Navy appears only in the logo's square and in `brand-soft` fills |
| QR codes | White box, dark code, in both modes. The only allowed `bg-white`, beside the preview frames in 11 |
| Pictures from sellers | No filter in dark. `Avatar` shows its square corners on `surface-2` |

## 2. Colour

### 2.1 Levuche tokens (`--lv-*`)

Source: `design/tokens/levuche-tokens.css:2-33`. The class is the name without `--lv-`: `bg-lv-canvas`, `text-lv-text-2`, `border-lv-line`. HSL is what BuildBase variables need (6.1).

| Token | Light | Dark | For |
|---|---|---|---|
| `canvas` | #F6F7FD | #0D0E26 | Page behind cards |
| `surface` | #FFFFFF | #14153A | Cards, tables, menus, fields, dialogs |
| `surface-2` | #EEF0FB | #1C1E4A | Hover, quiet panel, plain chip, own message bubble |
| `surface-3` | #E3E5F8 | #25275A | Pressed, selected row |
| `line` | #E3E5F3 | #2C2E63 | Card edges and dividers. Decoration only |
| `line-strong` | #7B7DA3 | #7072AE | Field and checkbox edges, switch off, timeline dots not reached |
| `text` | #14154A | #F1F2FC | Headings, main words |
| `text-2` | #3A3B5C | #C9CBF2 | Running text, labels |
| `text-3` | #5B5D7E | #A3A6D6 | Hints, times, counts |
| `link` | #24257A | #FFCB66 | Links |
| `brand` / `on-brand` | #24257A / #FFFFFF | same | Logo square, page badge. Nothing else |
| `brand-soft` / `on-brand-soft` | #E8E9FA / #24257A | #24265C / #D6D8FA | Selected menu item, `info` chip and banner |
| `primary` | #24257A | #FFB627 | Main action, selected marker, progress, timeline line done |
| `primary-hover` / `primary-active` | #33358F / #1B1C61 | #FFC24D / #E8A21A | Its states |
| `on-primary` | #FFFFFF | #14154A | Words on it |
| `accent` / `on-accent` | #FFB627 / #14154A | same | Count badge |
| `accent-strong` | #9E6400 | #FFB627 | Amber words on `surface` or `canvas` only |
| `accent-soft` / `on-accent-soft` | #FFF4DC / #6B4A00 | #3A2C08 / #FFD27A | `draft` chip, `warn` banner |
| `success` | #1C6B3A | #8FE0B0 | "Done" words and marks |
| `success-soft` / `on-success-soft` | #E3F5EA / #14532D | #0F3320 / #A7EBC2 | `ok` and `live` chips, `ok` banner |
| `danger` / `danger-hover` / `on-danger` | #B42318 / #912018 / #FFFFFF | #FF9B9B / #FFB4B4 / #14154A | Errors, destructive |
| `danger-soft` / `on-danger-soft` | #FDECEC / #8A1C14 | #3A1717 / #FFC2C2 | `fix` chip, `err` banner |
| `focus` | #24257A | #FFB627 | Focus ring |
| `overlay` | rgba(13,14,38,.48) | rgba(0,0,0,.6) | Behind dialogs |
| `skeleton` / `skeleton-shine` | #E9EBF7 / #F4F5FC | #1F2150 / #2A2C62 | Loading shapes |
| `tooltip` / `on-tooltip` | #14154A / #FFFFFF | #F1F2FC / #14154A | Tooltips, toasts |
| `tooltip-ok` / `tooltip-err` | #8FE0B0 / #FF9B9B | #1C6B3A / #B42318 | Toast icons |

Old names never used in new code: `bg, card, border, field-border, brand-2, success-bg, danger-border, shadow`.

### 2.2 Contrast, Levuche

Needs: words 4.5, edges of controls, rings and markers 3. **Bold fails.**

| Words or marker | on | Light | Dark |
|---|---|---|---|
| `text` | canvas, surface, surface-2, surface-3 | 15.9, 17.0, 15.0, 13.6 | 17.0, 15.7, 14.1, 12.4 |
| `text-2` | same four | 10.0, 10.7, 9.4, 8.6 | 12.0, 11.1, 10.0, 8.8 |
| `text-3` | same four | 5.9, 6.3, 5.6, 5.1 | 8.1, 7.5, 6.7, 5.9 |
| `text-3` | brand-soft | 5.3 | 6.0 |
| `link` | same four | 12.1, 13.0, 11.4, 10.4 | 12.6, 11.7, 10.5, 9.2 |
| `link` | brand-soft | 10.8 | 9.3 |
| `on-primary` | primary, hover, active | 13.0, 10.3, 15.2 | 9.7, 10.6, 7.8 |
| `on-brand-soft` (info) | brand-soft | 10.8 | 10.0 |
| `on-success-soft` (ok) | success-soft | 8.0 | 10.1 |
| `on-accent-soft` (draft) | accent-soft | 7.4 | 9.6 |
| `on-danger-soft` (fix) | danger-soft | 8.2 | 10.5 |
| `text-2` (plain) | surface-2 | 9.4 | 10.0 |
| `danger` | surface, canvas, surface-2 | 6.6, 6.2, 5.8 | 8.7, 9.4, 7.8 |
| `on-danger` | danger, hover | 6.6, 8.7 | 8.4, 10.1 |
| `success` | surface, canvas, surface-2 | 6.5, 6.1, 5.8 | 11.2, 12.2, 10.1 |
| `surface` (tick) | success | 6.5 | 11.2 |
| white (tick today, F4) | success | 6.5 | **1.56** |
| `accent-strong` | surface, canvas | 4.9, 4.6 | 10.0, 10.8 |
| `accent-strong` | surface-2 | **4.3** | 9.0 |
| `on-accent` | accent | 9.7 | 9.7 |
| `line-strong` (edge) | surface, canvas, surface-2, brand-soft | 4.0, 3.7, 3.5, 3.3 | 3.9, 4.3, 3.5, 3.1 |
| `focus`, `primary` (ring, marker) | surface, canvas, surface-2, surface-3 | 13.0, 12.1, 11.4, 10.4 | 10.0, 10.8, 9.0, 7.9 |
| `focus` | accent-soft, danger-soft, success-soft | 11.9, 11.3, 11.4 | 7.8, 9.1, 7.9 |
| `brand` (marker) | surface, brand-soft | 13.0, 10.8 | **1.35, 1.08** |
| `accent` (marker) | surface | **1.75** | 10.0 |
| `on-tooltip`; ok and err icons | tooltip | 17.0; 10.9, 8.4 | 15.3; 5.9, 5.9 |
| `line` | surface | 1.25, decoration | 1.40, decoration |

A test keeps this true: new `app/src/lib/contrast-table.test.ts` reads kit's `theme.css`, computes every row above and fails under 4.5 or 3. The four bold rows are listed there as pairs no code may use.

### 2.3 Creator tokens (`--site-*`)

A creator sets their own. The built-in values (`ui/src/tokens.css:259-294`) are a **sample creator's orange**, not a neutral default, so a page with no look must never reach them (F1).

| Token | Class | For |
|---|---|---|
| `bg`, `surface`, `surface-2` | `bg-site-*` | Page, card, inner panel and pill |
| `border` | `border-site-border` | Card edges. Decoration (1.2 to 1.3:1 in the sample), never the edge of a field |
| `text`, `text-2`, `link` | `text-site-*` | Words. **On `surface-2` only `text`** until F6 is live, and still preferred after |
| `button`, `on-button` | `bg-site-button`, `text-site-on-button` | Buttons, chosen option, timeline line done |
| `field`, `on-field`, `field-border` | in `SiteInput` | Inputs. The edge is 60% of the text over the page |
| `danger`, `danger-bg` | `text-site-danger` | Errors. Used by nothing today; F12 puts it to work |

`--site-danger` is fixed at #B91C1C (light) and #FCA5A5 (dark), so on a creator's own mid-tone page it can fail. F12 computes it: `siteThemeStyle` (`ui/src/system/theme.tsx:416`) sets `--site-danger` with `readableOn('#B91C1C', bg, 4.5)` for a light version and `readableOn('#FCA5A5', bg, 4.5)` for a dark one, then checks the answer on `surface`; if it fails there, it uses the page's `text`. For `auto` it writes `--site-light-danger` and `--site-dark-danger`, and `tokens.css` reads them as it does `--site-light-link`.

| Pair (sample colours) | Light | Dark |
|---|---|---|
| text on bg, surface, surface-2 | 18.0, 16.7, 15.1 | 17.2, 15.2, 12.4 |
| text-2 on same | 9.3, 8.6, 7.7 | 10.8, 9.6, 7.8 |
| link on same | 7.3, 6.8, 6.1 | 10.7, 9.4, 7.7 |
| danger on same | 6.5, 6.0, 5.4 | 9.9, 8.8, 7.2 |
| button words on button | 5.2 | 8.0 |
| field edge on bg, surface | 4.8, 4.4 | 6.7, 5.9 |

### 2.4 Tones

| Tone | Fill, words | Means | Banner twin |
|---|---|---|---|
| `live` | success-soft, on-success-soft, a dot | Visitors see it now. Only sites, pages, and a product on sale | none |
| `ok` | success-soft, on-success-soft | Done, and good | `ok` |
| `info` | brand-soft, on-brand-soft | Waiting on time, a bank or the other person | `info` |
| `draft` | accent-soft, on-accent-soft | Waiting on **you**; no harm yet | `warn` |
| `fix` | danger-soft, on-danger-soft | Act now, or lose money, a sale or a deadline | `err` |
| `plain` | surface-2, text-2 | Over, or off | none |

The person who reads decides the tone: the same request is `draft` to the seller and `info` to the buyer. Never blame a buyer with red for something they did.

### 2.5 The status map: one file for every status

New file **`app/src/lib/selling/statuses.ts`** (phase 0) replaces `app/src/lib/selling/status-tones.ts`, whose five functions stay as one-line wrappers until the six files that import it have moved.

```ts
import type { ChipTone } from '@/lib/app-ui';
export type StatusIcon = 'check' | 'clock' | 'refund' | 'bank' | 'truck' | 'return' | 'calendar'
  | 'chat' | 'pencil' | 'alert' | 'block' | 'wallet' | 'users' | 'store' | 'bag' | 'pause' | 'reply' | 'lock';
export type StatusDomain = 'order' | 'dispute' | 'request' | 'service' | 'booking' | 'parcel' | 'return'
  | 'payout' | 'seller' | 'site' | 'product' | 'fan' | 'invitation' | 'program' | 'share' | 'payment' | 'payee'
  | 'handover' | 'copy' | 'address' | 'news' | 'membership' | 'ticket' | 'course';
export type Reader = 'seller' | 'person';
/** `word` is a key of STATUS_WORDS (selling-copy.ts). `strong`: the one the person must act on. */
export type StatusLook = { tone: ChipTone; word: string; strong?: true };
/** null: that reader sees no chip for it. */
export interface StatusRow { icon: StatusIcon; seller: StatusLook | null; person: StatusLook | null }
/** By domain, then by KEY. A key is BuildBase's own value, or one that statusKey makes from it. */
export const STATUSES: Record<StatusDomain, Record<string, StatusRow>>;

export interface StatusFacts {
  status: string;                       // BuildBase's value, from `state` or `status`. A parcel not made yet: 'none'
  dueAt?: string | null;                // the moment that ends this state
  endsAt?: string | null;               // a booking's end
  outcome?: string | null;              // a request's outcome
  asked?: 'seller' | 'buyer' | null;    // Levuche waits for this side's answer
  trouble?: string | null;              // C10's `trouble`
  needs?: string | null;                // the small words of the table "What makes a key"
}
export function statusKey(domain: StatusDomain, facts: StatusFacts, now: Date, zone: string): string;
export function statusLook(domain: StatusDomain, key: string, reader: Reader): StatusLook | null;
export function mainStatus(facts: OrderFacts, reader: Reader, now: Date, zone: string):
  { domain: StatusDomain; key: string } | null;
/** The words of a look with its date, number and names in it; every name goes through shortName (4.9). */
export function statusWords(look: StatusLook, reader: Reader, values: StatusValues): string;
```

**A chip is always made in two steps**: `const key = statusKey('request', facts, now, zone); const look = statusLook('request', key, 'seller'); const words = look && statusWords(look, 'seller', { date, n, seller, buyer });`. `statusLook` never sees a date, `statusKey` never sees a reader. `now` and `zone` are handed in (one `now` for a whole page), so tests need no clock and a list never shows two different "today"s. `zone` is the reader's: `LocalTime`'s on the dashboard, 10 section 1.5's on buyer pages.

**`statusKey`, in full** (run for this document, with the edges below):

```ts
const DAY = 86_400_000;
const dayIn = (at: number, zone: string) =>          // "2026-12-25"
  new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at);
/** Whole days in the reader's zone: 0 is today, -1 yesterday. */
export const daysLeft = (due: string, now: Date, zone: string) =>
  Math.round((Date.parse(dayIn(Date.parse(due), zone)) - Date.parse(dayIn(now.getTime(), zone))) / DAY);
const over = (at: string | null | undefined, now: Date) => Boolean(at) && now.getTime() >= Date.parse(at!);

function clock(key: string, due: string | null | undefined, soon: number, end: string, now: Date, zone: string) {
  if (!due) return key;
  if (over(due, now)) return `${key}_${end}`;
  const days = daysLeft(due, now, zone);
  return days <= 0 ? `${key}_today` : days <= soon ? `${key}_soon` : key;
}

export function statusKey(domain: StatusDomain, facts: StatusFacts, now: Date, zone: string): string {
  const { status, dueAt, endsAt, outcome, asked, trouble, needs } = facts;
  switch (`${domain}.${status}`) {
    case 'request.open': return clock('open', dueAt, 2, 'late', now, zone);
    case 'request.accepted':
      return trouble === 'refund_failed' ? 'accepted_trouble' : needs === 'send_back' ? 'accepted_return' : 'accepted';
    case 'request.escalated': return asked ? `escalated_asked_${asked}` : 'escalated';
    case 'request.resolved': return outcome === 'no_reply' ? 'resolved_no_reply' : 'resolved';
    case 'dispute.needs_response':
    case 'dispute.warning_needs_response': return clock(status, dueAt, 2, 'over', now, zone);
    case 'booking.confirmed':
      return needs === 'missed_by_seller' ? 'missed_by_seller' : over(endsAt, now) ? 'confirmed_over' : 'confirmed';
    case 'parcel.none': return needs === 'late_answer' ? 'late_asked' : over(dueAt, now) ? 'none_late' : 'none';
    case 'order.part-failed': return over(dueAt, now) ? 'part-over' : 'part-failed';
    case 'fan.active':
    case 'fan.paused': return needs === 'terms' ? `${status}_terms` : status;
    default: return status;
  }
}
```

**What makes a key** (who fills the facts: `orderFacts(order)`, `requestFacts(request)` and `fanFacts(program)` in `order-parts.ts`, the only code that reads BuildBase's fields for a chip)

| Key | From | Edge |
|---|---|---|
| `open` · `open_soon` · `open_today` · `open_late` | `clock.answerBy`: 3 or more days left · 2 or 1 · its last day · reached | `now` equal to `answerBy` is late. One millisecond before is `open_today` |
| `needs_response`, `warning_needs_response`, each with `_soon`, `_today`, `_over` | the dispute's `answerBy`, same steps | A day counts in the reader's zone: due 28 Dec 00:00 UTC is 27 Dec in New York, so 2 days left there and 3 in London |
| `accepted_trouble` | C10 `trouble` is `refund_failed` | wins over `accepted_return`. `trouble: 'not_done'` (a move or a file was refused) keeps `accepted`: no money failed, and the panel says what to try again |
| `accepted_return` | `needs: 'send_back'`: kind `return`, accepted, the buyer hasn't sent it | after "I’ve sent it" the return's own chip takes over |
| `escalated_asked_seller`, `escalated_asked_buyer` | `asked`: the side of C10's `staffAsk.to` while `answeredAt` is empty | one question is open at a time |
| `resolved_no_reply` | `outcome: 'no_reply'` | |
| `confirmed_over` | the call's end is reached | |
| `missed_by_seller` | `needs`: `missed` on the booking (C55), or a request with reason `seller_no_show` was accepted | wins over `confirmed_over` |
| `none`, `none_late`, `late_asked` | a paid order with units to send and no parcel; `shipBy` reached; the newest of `lateNotices` has no `lateAnswer` and its `answerBy` is ahead (C30, B-08, M57) | a notice whose silence means "wait" has `answerBy: null`: never this key, but `none` or `none_late` by the new day; the page still offers "Cancel and get a refund". After an `answerBy` that meant "cancel": a refund on its way |
| `part-failed`, `part-over` | a part's card was refused; `graceUntil` reached (M58) | |
| `active_terms`, `paused_terms` | new terms not agreed yet; `pausedFor: 'terms'` (C15, C57) | |
| `refund_failed`, `refund_outside` | a refund ended `failed` or `canceled` and that money is still owed · the order's `settledOutside[]` covers all of it (C53, 31 §4.6) | part covered: still `refund_failed`. A later refund that settles wins over both |

- `person` is the buyer, or the fan for the fan rows. On a creator's page the same word shows in ui's `Badge`, which has no tones of ours: `tone={look.strong ? 'solid' : 'soft'}`. Rows marked **S** have `strong: true`. `solid` is today's own tone (`ui/src/atoms/text.tsx:90`); no new one is made (F10).
- An unknown key answers `{ tone: 'plain', word: 'unknown' }`, whose words are "Being checked", and logs `status_unknown` with domain and value once. It never throws, and shows neither the raw word nor "Unknown".
- Codes are BuildBase's own (30-api, 31-data). New collections answer them in the field `state` (M37), older ones in `status`: `StatusFacts.status` takes the value, not the field's name. Codes keep `cancelled`; the word people read is "Canceled" (American spelling).
- Words live in `app/src/lib/selling-copy.ts` as `STATUS_WORDS.seller` and `STATUS_WORDS.person`. The words below are those of 50-messages.md 5.4; if a word differs there, 50 wins and this file changes nothing else.
- Words with a number take plurals from the words file: `{n, plural, one {1 day left} other {# days left}}`; `{n, plural, =0 {Late} one {Late by 1 day} other {Late by # days}}` (0: it ran out earlier today). `_today` has no number: "Last day". Never "0 days left", never "1 days".
- **A name in a chip goes through `shortName(name, 24)`** (4.9). The whole name stands in the same row, in words that wrap.
- Test `statuses.test.ts`: every value of BuildBase's enums below, put through `statusKey` with every fact and each edge (exactly 2 days, exactly 3, the last day, exactly now, no date at all, a zone west and one east of UTC), gives a key that has a row; every row has a word; every key in `STATUSES` can be reached or is a raw value; no two rows of one domain and reader share a word with a different tone, but "{n} days left" and "Last day" may. Enum values are copied into the test with their source path.
- The icon shows in `Timeline`, in the leading square of `PurchaseRow` and in the Inbox list. **Never inside a chip.**

**Order** (`standingOf`, `app/src/lib/selling/order.ts:176`, plus free claims)

| Key | Icon | Seller | Person |
|---|---|---|---|
| `paid` | check | ok, Paid | none, the date is enough |
| `claimed` (total 0) | check | ok, Free | none, "Free" stands in the money line |
| `confirming` | clock | info, Payment confirming | info, Payment confirming |
| `not-completed` | block | plain, Not paid | never listed |
| `part-paid` | clock | info, Deposit paid | info, Deposit paid |
| `part-failed` (a part's charge was refused) | alert | info, Rest not paid | draft **S**, Pay the rest |
| `part-over` (its last day passed, M58) | block | plain, Not paid in full | plain, Not paid in full |
| `refund_sending` (made, not settled) | refund | info, Refund being sent | info, Refund being sent |
| `refund_failed` | alert | fix, Refund failed | info, Refund didn’t go through |
| `refund_outside` (`settledOutside`, C53) | refund | plain, Paid back another way | plain, Paid back another way |
| `partly-refunded` | refund | info, Partly refunded | info, Partly refunded |
| `refunded` | refund | plain, Refunded | plain, Refunded |
| `disputed` | bank | fix, Disputed with their bank | info, Disputed with your bank |

**"Refunded" is said only when the refund has settled** (`order.refund_settled`, M70). A refund that is `pending` is `refund_sending`, whatever BuildBase's order already counts; only `succeeded` makes `partly-refunded` or `refunded`. `failed` and `canceled` with money still owed are `refund_failed`, on lists and as a `fix` banner on SS-09, until a later refund settles or the seller presses "I paid them another way" on the order (`POST WS/sales/{id}/settled-outside`). `settledAt` on the refund row (31 §4.6) is what `orderFacts` reads. An inquiry (`warning_*`) doesn't make an order `disputed`: BuildBase leaves it as it stands (`chargedBack`, `os/packages/shared/src/utils/commerce/orders.ts:742`).

**Bank dispute** (Stripe's statuses, `os/packages/shared/src/utils/commerce/fraud.ts:273`)

| Key | Icon | Seller | Person |
|---|---|---|---|
| `warning_needs_response` | bank | draft, The bank has a question | info, Your bank has a question |
| `warning_needs_response_soon` | bank | draft, {n} days left | same |
| `warning_needs_response_today` | alert | fix, Last day | same |
| `warning_needs_response_over` | bank | plain, Too late to answer | same |
| `warning_under_review` | bank | info, With the bank | same |
| `warning_closed` | check | ok, Closed, no money moved | none |
| `needs_response` (3 days or more) | bank | fix, Answer by {date} | info, Disputed with your bank |
| `needs_response_soon` (2 or 1) | alert | fix, {n} days left (1: "1 day left") | same |
| `needs_response_today` | alert | fix, Last day | same |
| `needs_response_over` | alert | plain, Too late to answer | same |
| `under_review` | bank | info, Sent to the bank | same |
| `won` | check | ok, You won | none |
| `lost`, also after "Let it go" | bank | plain, Bank sided with the buyer | plain, Refunded by your bank |

The chip never carries the hour. The line beside it does: a bank's day always reads with its time and zone (`DeadlineLine kind="bank"`, 4.3). An inquiry holds no request and allows a refund (M68), so its words never say "disputed".

**Request** (states of M12)

| Key | Icon | Seller | Person |
|---|---|---|---|
| `open` (3 days or more) | reply | draft, Waiting for you | info, Waiting for {seller} |
| `open_soon` (2 or 1) | reply | draft, {n} days left | info, Waiting for {seller} |
| `open_today` | alert | fix, Last day | info, Waiting for {seller} |
| `open_late` | alert | fix, Late by {n} days | draft **S**, You can write to Levuche |
| `waiting_buyer` | chat | info, Waiting for the buyer | draft **S**, Waiting for you |
| `accepted` | check | draft, You said yes | ok, {seller} said yes |
| `accepted_return` | return | info, Waiting for the parcel | draft **S**, Send it back by {date} |
| `accepted_trouble` | alert | fix, Refund failed | info, Refund didn’t go through |
| `declined` | block | plain, You said no | plain, {seller} said no |
| `escalated` | chat | info, With Levuche | info, With Levuche |
| `escalated_asked_seller` | chat | draft, Levuche asks you | info, With Levuche |
| `escalated_asked_buyer` | chat | info, With Levuche | draft **S**, Levuche asks you |
| `resolved` | check | plain, Settled | plain, Settled |
| `resolved_no_reply` | clock | plain, Closed, no reply | plain, Closed |
| `withdrawn` | block | plain, Taken back | plain, You took this back |
| `on_hold` (a real dispute only, M68) | bank | info, On hold: bank dispute | info, On hold |

SB-37 uses these words and no others; "{n} days left" beside "Waiting for {seller}" stands in the row's line, not in the chip.

**Service order** (`REQUEST_GROUPS`, `app/src/lib/selling/requests-view.ts`)

| Group | Icon | Seller | Person |
|---|---|---|---|
| `new` | pencil | draft, New | info, {seller} has your order |
| `in-progress` | pencil | info, In progress | info, In progress |
| `due-soon` | clock | draft, Due soon | info, In progress |
| `late` | alert | fix, Late | info, Late |
| `delivered` | check | ok, Delivered | ok, Delivered |
| `refunded` | refund | plain, Refunded | plain, Refunded |

`new` was `info` in today's code (`status-tones.ts:37`). It waits on the seller, so it is `draft`.

**Booking** (`os/packages/shared/src/utils/commerce/bookings.ts:528`)

| Status | Icon | Seller | Person |
|---|---|---|---|
| `held` | clock | never listed | never listed |
| `requested` | calendar | draft, Asks for this time | info, Waiting for {seller} |
| `confirmed` (to come) | calendar | info, Booked | info, Booked |
| `confirmed_over` (attendance not set) | calendar | draft, Did they come? | plain, Over |
| `attended` | check | ok, They came | plain, Over |
| `no_show` | block | plain, They didn’t come | plain, Over |
| `missed_by_seller` (phase 3) | block | plain, You missed it | draft **S**, {seller} missed it |
| `cancelled` | block | plain, Canceled | plain, Canceled |
| `declined` | block | plain, Turned down | plain, {seller} said no |
| `expired` | clock | plain, Not answered in time | plain, Not answered in time |

**Parcel** (`os/packages/shared/src/utils/commerce/shipping.ts:933`)

| Status | Icon | Seller | Person |
|---|---|---|---|
| `none` (paid, nothing sent) | bag | draft, To send | info, Being prepared |
| `none_late` (send-by day passed) | alert | fix, Late to send | info, Being prepared |
| `late_asked` (B-08 waits for the buyer, M57) | clock | info, Waiting for the buyer | draft **S**, Wait or cancel? |
| `label_created` | bag | draft, Not sent yet | info, Being prepared |
| `in_transit` | truck | info, On its way | info, On its way |
| `out_for_delivery` | truck | info, Out for delivery | info, Out for delivery |
| `delivered` | check | ok, Delivered | ok, Delivered |
| `failure` | alert | fix, Couldn’t be delivered | draft **S**, Couldn’t be delivered |
| `returned` | return | fix, Came back | info, On its way back |
| `cancelled` | block | plain, Canceled | plain, Canceled |

A line that is refunded in full, or canceled, has no `none` or `none_late` chip: only units still owed count (`linesOwed`, C2). A parcel that reads `returned` or `failure` is shown until there is a refund or a second parcel; its To do row is `came_back`. A parcel sent by hand stays `in_transit` until somebody presses Mark delivered; 60 days after its day it no longer counts as open (C2), the chip stays.

An order still to send with money taken by an open dispute has no `none` or `none_late` chip: hold it back; the dispute's chip is the one shown.

**Return** (`os/packages/shared/src/utils/commerce/shipping-returns.ts:178`)

| Status | Icon | Seller | Person |
|---|---|---|---|
| `requested` | return | as the request's clock | info, Waiting for {seller} |
| `approved` | return | info, Waiting for the parcel | draft **S**, Send it back by {date} |
| `in_transit` | truck | info, On its way to you | info, On its way back |
| `delivered` | return | draft, Check it and refund | info, {seller} has it |
| `refunded` | refund | plain, Refunded | plain, Refunded |
| `rejected` | block | plain, Turned down | plain, {seller} said no |

A parcel that came back damaged or empty: the seller may turn the refund down after `delivered`; the return stays `delivered` and the request's `declined` is the chip.

**Payout to the seller's bank** (Stripe)

| Status | Icon | Seller |
|---|---|---|
| `pending` | clock | info, Being prepared |
| `in_transit` | bank | info, On its way to your bank |
| `paid` | check | ok, Paid out |
| `failed` | alert | fix, Came back |
| `canceled` | block | plain, Canceled |

**Seller** (`os/packages/shared/src/utils/commerce/marketplace.ts:147`) and closing (M8). Only sellers see these.

| Status | Icon | Seller |
|---|---|---|
| `pending`, `onboarding` | store | draft, Finish setting up |
| `in_review`, `awaiting_approval` | clock | info, Being checked |
| `active` | check | ok, Can sell |
| `action_needed` | alert | draft, Stripe needs something by {date} |
| `restricted` | alert | fix, Can’t sell until you fix it |
| `paused` | pause | fix, Paused by Levuche |
| `owner_blocked` (C1's pause reason) | block | fix, Can’t sell |
| `needs_holder` (`needsHolder`, 11 §0.1; selling goes on) | users | draft, Agree to the terms |
| `terms_due`, `terms_over` (`termsDue`; M79) | clock, alert | draft, Agree by {date} · fix, Can’t sell until you agree |
| `rejected`, `unsupported` | block | fix, Can’t sell |
| `disconnected` | block | plain, Payments not connected |
| `contact_pending` (`contactEmailPending`, S-39) | clock | draft, Confirm this email |
| `name_review` (`nameReview`, C24) | clock | info, Name being checked |
| `windDown.closing` | clock | draft, Closing |
| `windDown.closed`, seller `closed` | lock | plain, Closed |
| closed and followed by a new seller of the same site (`endedBy`, M92) | lock | plain, Closed. Shown only above that seller's old orders and payouts: "Before {date}". The site's own chip is the new seller's |

**Site**: live `live` "Live" · changes not published `draft` "Changes to publish" · never published `draft` "Not live yet" · offline `plain` "Offline" · stopped by us `fix` "Paused by Levuche" · closing `draft` "Closing" · closed `plain` "Closed" · removed `plain` "Deleted". On the buyer site only "Closed" shows, `plain`, beside the seller's name.

**Product**. The state is worked out by `app/src/lib/selling/product-state.ts` (SS-04) from BuildBase's status (`os/packages/shared/src/utils/commerce/statuses.ts:7`), the draft, the live version and the live check. One list of words, 50-messages 2.2; it replaces the second list at `app/src/lib/selling-copy.ts:1003`.

| State | From | Icon | Seller |
|---|---|---|---|
| `draft` | `draft` | pencil | draft, Draft |
| `ready` | `published`, in no section, or in one and **not confirmed** (the line under it says which, 50 §2.2) | bag | info, Ready |
| `waiting` | confirmed with Put on sale, and the site isn't published since. Never before that press | bag | draft, Goes on sale when you publish |
| `live` | `published`, live, and a buyer can buy it now | bag | live, On sale |
| `blocked` | live, but the seller, a policy or a shipping rate stops it | alert | fix, Not taking orders |
| `soldOut` | live, nothing left | bag | plain, Sold out |
| `linkOnly` | `unlisted` | bag | info, Link only |
| `review` | `pending_review` | clock | info, Waiting for review |
| `refused` | `rejected` | block | fix, Turned down |
| `archived` | `archived` | block | plain, Archived |

**Fan in a program** (`os/packages/shared/src/utils/commerce/affiliates.ts:98`), invitations, programs

| Status | Icon | Seller | Person (fan) |
|---|---|---|---|
| `pending` | users | draft, Waiting for you | info, Waiting for {seller} |
| `active` | check | ok, Active | ok, Active |
| `active_terms` (new terms, still time) | clock | ok, Active | draft **S**, Agree to the new terms |
| `paused` | pause | plain, Paused | plain, Paused by {seller} |
| `paused_terms` | pause | plain, Paused: new terms | draft **S**, Agree to the new terms |
| `banned` | block | plain, Removed | plain, Ended |
| `ended` (the seller lets them ask again; nothing lost comes back; 30-api C35) | block | plain, May ask again | plain, Ended |
| asked and got a no | block | plain, Said no | plain, Ended |
| invitation `pending` | users | info, Invited | draft, Join? |
| invitation `accepted` / `declined` | check / block | ok, Joined / plain, Said no | none |
| program on / off / site closing | users | ok, On / plain, Off / plain, Ended | none / plain, Paused / plain, Ended |

**A fan's share and payment** (`COMMISSION_STATUS` and `AFFILIATE_PAYOUT_STATUS`, same file, lines 112 and 153)

| Status | Icon | Seller | Person (fan) |
|---|---|---|---|
| share `pending` | clock | info, Held | info, Held |
| share `approved` | wallet | info, Ready | info, Ready |
| share `paid` | check | ok, Paid | ok, Paid |
| share `reversed`, `void` | refund | plain, Taken back | plain, Taken back |
| payment `pending` | clock | info, On its way | info, On its way |
| payment `paid` | check | ok, Paid | ok, Paid |
| payment `failed` | alert | info, Came back | fix, Came back |
| payee `needs_details` (no PayPal address) | wallet | info, No PayPal address yet | draft, Add your PayPal email |
| payee `pending` is set (address waits for the emailed link) | clock | none | draft, Open the link we sent |
| payee `holdUntil` is ahead (the 72-hour wait) | clock | none | info, Starts {date} |
| payee `problem` (a payment came back and nothing was changed since) | alert | none | fix, PayPal couldn’t pay it |
| payee `needs_country` (country or legal name missing, M77) | wallet | none | draft, Tell us where you live |
| payee `needs_tax_form` (C56) | wallet | none | draft, Tax form needed |
| payee `blocked` | block | none | fix, We can’t pay this address |

The hold's end stands beside the chip as a date ("until 24 Dec 2026"), not in it.

**Handing a site over** (phase 4, `workspaces_owner_changes`, 31-data 4.15). Both readers are sellers: the one who hands over, and the one who gets it.

| State | Icon | Who hands over | Who gets it |
|---|---|---|---|
| `offered` | users | info, Waiting for {email} | draft, Say yes or no |
| `accepted` | clock | info, Moving | info, Moving |
| `waiting_seller` | store | info, Waiting for {name} to set up selling | draft, Finish setting up |
| `done` | check | ok, Handed over | ok, Yours |
| `declined` | block | plain, Said no | none |
| `cancelled`, `expired` | block | plain, Taken back / plain, Ran out | plain, Taken back / plain, Ran out |

**A person's account** (buyer site). Copy of their data (30-api C21): `making` `info` "Being made" · `ready` `ok` "Ready" · `failed` `fix` "Didn’t work" · `gone` no chip. Second email (phase 4, `users_emails`): `pending` `draft` "Open the email we sent" · `verified` no chip, "Main" `plain` on the main one · `removed` not listed.

**Emails to buyers** (`SEL/emails/page.tsx:151`): queued and sending `info`; sent `ok`; cancelled and stopped `plain`. Words as today.

**Phase 5**, so nobody invents them later

| Domain, status | Icon | Seller | Person |
|---|---|---|---|
| membership `trialing` | clock | info, Free trial | info, Free until {date} |
| membership `active` | check | ok, Active | none |
| membership `past_due` | alert | info, Payment failed | fix **S**, Payment failed |
| membership ending at its period's end | clock | plain, Ends {date} | info, Ends {date} |
| membership `ended`; `incomplete` | block | plain, Ended; never listed | plain, Ended; never listed |
| ticket `valid` / `used` / `valid`, event over / `void` | calendar | info, Not used yet / ok, Used / plain, Not used / plain, Canceled | none / plain, Used / plain, Over / plain, Canceled |
| course not started / going / finished | bag | plain, Not started / info, {n}% done / ok, Finished | same words |

**Order of importance** when a row has room for one chip. `mainStatus` puts each part of the order through `statusKey` and takes the first that stands in the reader's list. SB-31, SB-09, SS-03, SS-08, SS-18 and SS-19 all use this one function, so one order never shows two different chips on two lists. The buyer site has no table of its own.

```ts
type OrderFacts = { order: StatusFacts } & Partial<Record<'dispute' | 'request' | 'return' | 'parcel' | 'booking' | 'service', StatusFacts | null>>;
const FIRST: Record<Reader, readonly string[]>;   // the two lists below; "x.*" fits any key of x
export function mainStatus(facts: OrderFacts, reader: Reader, now: Date, zone: string) {
  const here = Object.entries(facts).flatMap(([domain, one]) =>
    one ? [{ domain: domain as StatusDomain, key: statusKey(domain as StatusDomain, one, now, zone) }] : []);
  for (const want of FIRST[reader]) {
    const hit = here.find(({ domain, key }) => want.endsWith('*')
      ? `${domain}.${key}`.startsWith(want.slice(0, -1)) : `${domain}.${key}` === want);
    if (hit) return hit;
  }
  return null;
}
```

| | `FIRST.seller` | `FIRST.person` |
|---|---|---|
| 1 | `dispute.needs_response_today`, `_soon`, `dispute.needs_response` | `request.open_late`, `request.escalated_asked_buyer`, `request.waiting_buyer`, `request.accepted_return` |
| 2 | `order.refund_failed`, `request.accepted_trouble`, `request.open_late`, `service.late`, `parcel.none_late`, `parcel.failure`, `parcel.returned` | `parcel.late_asked`, `order.part-failed`, `booking.missed_by_seller`, `parcel.failure` |
| 3 | `dispute.warning_needs_response`, `_soon`, `_today` | `request.open`, `_soon`, `_today`, `return.in_transit`, `return.delivered`, `request.accepted`, `request.accepted_trouble`, `request.escalated`, `request.escalated_asked_seller` |
| 4 | `request.escalated_asked_seller`, `request.open_today`, `_soon`, `request.open`, `request.accepted` | `dispute.lost`, `dispute.needs_response*`, `dispute.under_review`, `dispute.warning_*`, `request.on_hold` |
| 5 | `return.delivered`, `service.new`, `service.due-soon`, `parcel.none`, `parcel.label_created`, `booking.confirmed_over` | `order.refund_failed`, `order.refund_sending`, `order.refunded`, `order.partly-refunded`, `order.part-over` |
| 6 | `dispute.under_review`, `dispute.warning_under_review`, `dispute.lost`, `order.refund_sending`, `order.refunded`, `order.partly-refunded`, `order.part-failed`, `order.part-over` | `booking.cancelled`, `order.part-paid` |
| 7 | `request.waiting_buyer`, `request.accepted_return`, `request.escalated`, `request.on_hold`, `return.in_transit`, `parcel.late_asked` | `parcel.*`, `booking.*`, `service.*`, `order.*` |
| 8 | `parcel.*`, `booking.*`, `service.*`, `order.*` | |

- A settled, declined or withdrawn request isn't in the lists: it would hide the refund or the parcel. A won dispute isn't either.
- `orderFacts` leaves out what no longer matters: a refunded order passes no parcel, booking or service; `accepted_return` ends once the return is on its way.
- Several of one kind: the open dispute due soonest (M68), the live request due soonest, the parcel furthest behind.
- `mainStatus` answers a key whose look may be null for that reader (`order.paid` for a person). Then the row has no chip.
- **The count beside Requests** (buyer site) is the number of orders that wait for the buyer: a request that is `waiting_buyer`, `accepted_return` or `escalated_asked_buyer`, a parcel that is `late_asked`, a call that is `missed_by_seller` and unanswered; plus unread talks. SB-37 lists exactly these: requests from C10, the other two from `GET ME/orders?answer=due` (C8). An order that waits for two reasons counts once. The Inbox count (seller) is `open*`, `accepted`, `accepted_trouble`, `escalated_asked_seller`, plus unread talks and disputes to answer. "Waiting for you" as a filter is the same list (11 SS-16).

Money taken back shows as "−$20.00" (U+2212) with its word. Never red digits alone.

## 3. Type, space, shape, motion, focus

### 3.1 Type, Levuche look

Source: `design/tokens/levuche-tokens.css:35-59`. Inter for words, Sora for titles only.

| Class | Size, line, weight | For |
|---|---|---|
| `font-app-display text-app-display` | Sora 28/34, 700, -0.02em | The page's title. One on a screen. Never with `font-semibold` (F33) |
| `font-app-display text-app-title` | Sora 18/26, 600, -0.01em | Dialog, sheet and panel titles |
| `text-app-heading` | Inter 15/22, 600 | Card title, group heading |
| `text-app-metric` | Inter 24/30, 600, tabular | One big number |
| `text-app-body` | Inter 14/20 (15 on touch), 400 | Text |
| `text-app-body-strong` | 14/20, 600 | Emphasis, total row |
| `text-app-label` | 13/18, 500 | Labels, buttons, table heads |
| `text-app-small` | 12/16, 400 | Hints, chips, times. Nothing smaller |

- Numbers in columns and totals: `tabular-nums`. Text lines up to 68 characters (`max-w-[68ch]`).
- Sentence case. No spaced capitals (F24).
- Text fields are 16 px on touch, so an iPhone doesn't zoom (`fieldBox`, `app/src/lib/app-ui.ts`).

### 3.2 Type, creator look

`SiteHeading` `sm` 16, `md` 20, `lg` 24, all 700 (`ui/src/atoms/text.tsx:5`). `SiteText` 16. Small lines `text-sm` 14; `text-xs` 12 is the floor and only for a kind line or a pill. The creator's font and text size setting apply; sizes are in rem, so never write px for type.

### 3.3 Space

4 px grid: 4, 8, 12, 16, 20, 24, 32, 48.

| Where | Levuche | Creator |
|---|---|---|
| Screen edge | `p-4 md:p-6` | 16/24, 24/40 from 640 (`CreatorPage`) |
| Between blocks | `gap-5` (20) | `gap-5` |
| In a card | `p-4`, `p-3` when `tight` | `p-4` |
| In a form | `gap-4` between fields, `gap-1` label to box | same |
| Icon to word | `gap-2` | `gap-2` |

### 3.4 Sizes to tap

| Control | Mouse | Touch (`pointer: coarse`) |
|---|---|---|
| `h-app-control-xs`, `-sm`, default, `-lg` | 24, 28, 32, 40 | 44 for all |
| Links that stand alone in a list or under a card, Levuche; items of `SubMenu` (today `min-h-9` always, `AUI/sub-menu.tsx:69`) | `min-h-9` | `min-h-11` (`pointer-coarse:min-h-11`) |
| `min-h-control`, `-md`, `-lg` on creator pages | 44, 48, 52 | 48, 52, 56 |
| Checkbox, radio | 16 (app), 22 (creator) in a row of full height | the row is the target |

The buyer site's visitors are mostly on phones, so its row actions use `size="md"` at least, never `sm`.

### 3.5 Shape, lines, shadows

| Thing | Value |
|---|---|
| Corners, app | `rounded-app-xs` 4 checkbox · `-sm` 6 · `-md` 8 controls · `-lg` 12 cards, menus, banners, bubbles · `-xl` 16 dialogs, sheets · `rounded-full` chips and dots only |
| Corners, creator | `rounded-block-inner` (three quarters of the page's radius), `rounded-site-button` |
| Lines | 1 px. Cards `border-lv-line`, fields `border-lv-line-strong`. Creator cards 1 px `border-site-border` (F27) |
| Shadows | Only on floating things. `shadow-app-xs` 0 1 2 at .06 · `-md` 0 8 24 at .12 and 0 2 4 at .06 · `-lg` 0 24 64 at .2, all rgb(20,21,74). Dark: black at .4, .5, .6 |

### 3.6 Widths and breakpoints

Tailwind's: 640, 768, 1024, 1280.

| Below 640 | 640 to 767 | 768 to 1023 | From 1024 |
|---|---|---|---|
| Tables stack into cards, dialogs become bottom sheets, buttons in a dialog go full width | Tables are tables | Side menu is a rail of icons; the buyer site's menu is a row | Full side menu 232; Selling's own menu beside the content |

This table is for the frame (menus, top bar, dialogs). What stands **inside** a Selling screen goes by the room of its content: 4.7.

Content `max-w-app-content` 1200, one order in the dashboard (SS-09) included · forms, SS-21 and one thing on the buyer site `max-w-app-form` 560 · reading width in Selling 720 (`max-w-180`) · side menu 232 · rail 56 · top bar 52, 48 on a phone · bottom bar 60 plus the safe area. Every grid starts with `grid-cols-1`.

### 3.7 Motion

| What | Time, curve |
|---|---|
| Press, colour | 120 ms, `ease-app-out` (.23,1,.32,1) |
| Enter, leave | 180 ms, same |
| Sheet | 240 ms, `ease-app-drawer` (.32,.72,0,1) |

Only opacity and transform move. All off under `prefers-reduced-motion`. A press scales to .97 in the app; nothing scales on creator pages. The buyer site has no movement but the button's colour and press.

### 3.8 Focus

- App: `focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lv-focus`. Fields: edge turns `focus`, plus a 1 px ring.
- Creator pages: 2 px in the text colour where the control sits, 2 px gap (`app/sites/src/site.css`, `:focus-visible`).
- After a form comes back with errors, focus goes to the summary (`FormErrors`, 4.3). No script means `autofocus` on the summary's container: it has `tabindex="-1"` and `autofocus`. A page has one `autofocus`, so no field gets it; the summary's links lead to the fields.
- After a press that went well, focus goes to the notice (`SiteNotice`, or the `Banner` a 303 brings on the buyer site), for the same reason: a page drawn afresh has no "change" that a live region could read out.
- Dialogs give focus back to what opened them (native `<dialog>`).

### 3.9 Layers

`z-(--lv-z-sticky)` 10, dropdown 30, sheet and bottom bar 40, dialog 50, Stripe overlays 55, toast 60, tooltip 70. Never a raw number.

## 4. Components

### 4.1 `app-ui` free of Next (phase 0, before any other design work)

**What imports `next/*` today.** Three files in `app-ui` itself; following the imports there are **seven** to change (M27), because `app-ui/index.ts:18` re-exports `icon-button.tsx`, and the buyer site also needs `data-table`:

| File | Import | Change |
|---|---|---|
| `AUI/button.tsx:3` | `next/link` | `AppLink`; `ButtonLink` takes `AppLinkProps & Look` |
| `AUI/list-row.tsx:1` | `next/link` | `AppLink` |
| `AUI/sub-menu.tsx:1` | `next/link` | `AppLink` |
| `app/src/components/icon-button.tsx:1` | `next/link` | `AppLink` |
| `DT/table-controls.tsx:1` | `next/link` | `AppLink` |
| `DT/list-controls.tsx:1` | `next/link` | `AppLink` |
| `DT/table-search-box.tsx:4` | `next/navigation` | `useGo()`; no router means the plain form submits |

`app/src/components/link-pending.tsx` stays on Next. It isn't part of `app-ui`, and it keeps working because the app's provider draws a real Next link.

**New `AUI/link.tsx`**

```tsx
'use client';
import { createContext, useContext, type AnchorHTMLAttributes, type ComponentType, type ReactNode, type Ref } from 'react';

export type AppLinkProps = AnchorHTMLAttributes<HTMLAnchorElement> & {
  href: string;
  /** For the app's router; a plain link leaves them out. */
  prefetch?: boolean | null; replace?: boolean; scroll?: boolean;
  ref?: Ref<HTMLAnchorElement>;
};
type Links = { Link: ComponentType<AppLinkProps>; go: ((href: string) => void) | null };

function PlainLink({ prefetch: _p, replace: _r, scroll: _s, ...props }: AppLinkProps) {
  return <a {...props} />;
}
const LinksContext = createContext<Links>({ Link: PlainLink, go: null });

export function LinksProvider({ value, children }: { value: Links; children: ReactNode }) {
  return <LinksContext.Provider value={value}>{children}</LinksContext.Provider>;
}
export function AppLink(props: AppLinkProps) {
  const { Link } = useContext(LinksContext);
  return <Link {...props} />;
}
/** Changes the address in place, or null where there is no router. */
export const useGo = () => useContext(LinksContext).go;
```

**New `app/src/components/next-links.tsx`** (the only place that joins the two)

```tsx
'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, type ComponentType, type ReactNode } from 'react';
import { LinksProvider, type AppLinkProps } from '@/components/app-ui/link';

export function NextLinks({ children }: { children: ReactNode }) {
  const router = useRouter();
  const value = useMemo(() => ({
    Link: Link as ComponentType<AppLinkProps>,
    go: (href: string) => router.replace(href, { scroll: false }),
  }), [router]);
  return <LinksProvider value={value}>{children}</LinksProvider>;
}
```

| Step | Detail |
|---|---|
| Mount | `app/src/app/layout.tsx`, just inside `ThemeProvider`, around `BuildbaseProvider` |
| Why a client file and not a prop | `ListRow`, `SubMenu` and the table parts are server components. They may draw a client component but can't read context, so the context is read inside `AppLink` |
| Forgotten provider | Links still work, as full page loads. `global-error.tsx` draws its own `<html>`, so it relies on this |
| Buyer Worker and `cn` | Every `app-ui` part takes `cn` from `@levuche/kit`'s main entry, whose source wasn't seen. Before the first Worker build look at what that entry pulls in; if anything needs a browser, kit gets a small entry `@levuche/kit/cn` and `app-ui` imports that |
| Search box | `TableSearchForm`: `const go = useGo()`. In `onSubmit` and `onInput`: `if (!go) return;` first, so the form submits by itself. The path is `window.location.pathname` in place of `usePathname()` |
| Export | `AppLink`, `LinksProvider`, `useGo` from `AUI/index.ts` |
| Types | `ButtonLink` callers that pass an object as `href`: none may remain; `tsc` finds them |
| Test 1 | `AUI/no-next.test.ts`: walk imports from `AUI/index.ts` and `DT/index.ts` with the walker of `app/sites/src/stylesheet-sources.test.ts` (move it to `app/src/test/reached.ts`), and fail on any `next/` or `next-themes` import |
| Test 2 | `renderToStaticMarkup(<ButtonLink href="/x" prefetch={false}>…)` with no provider gives an `<a>` with no `prefetch` attribute |
| Test 3 | `app/e2e/controls.spec.ts`: a press on a `ListRow` in the dashboard doesn't reload the page |

**What works with no script.** The buyer site draws with `renderToStaticMarkup` and nothing takes over in the browser (`/buyer.js` isn't React and starts none of these parts), so only this list is allowed there. ESLint holds it (section 11).

| Allowed as they are | Allowed with a change | Not allowed |
|---|---|---|
| `Button` (`type="submit"`), `ButtonLink`, `Card`, `CardHeader`, `Metric`, `ListRow`, `Avatar`, `StatusChip`, `CountBadge`, `Banner`, `EmptyState`, `ScreenState`, `SubMenu`, `Progress`, `Table` parts, `TableFilters`, `TablePagination`, `TableSearch` | `TextField`, `TextArea`, `SelectField`, `Checkbox`, `Radio`: uncontrolled only (`name`, `defaultValue`) | `IconButton`, `IconLink`, `Tip` (their name shows only by script), `Menu`, `Tabs`, `SegmentedControl`, `Dialog`, `Sheet`, `ConfirmDialog`, toasts, `Switch`, all date fields, `SaveStatus`, `OfflineBanner`, `CopyAddress`, `LocalTime` |

In place of the last column: words beside every icon · `<details>` for a menu · links for tabs · radios with "Save" in place of a segmented control or a switch · a confirm page for a dialog · `303` with a banner for a toast · the link shown whole to select, with a Copy button that only `/buyer.js` shows · times drawn by the server in the visitor's zone, `request.cf.timezone`, as `/buy` does (`app/sites/src/buy.ts:824`), always with the zone's name.

### 4.2 How the buyer Worker gets its CSS (phase 2; the shared file in phase 0)

It copies the way sites does it (`app/sites/build-css.mjs`, `app/sites/src/site.css`): Tailwind runs before the deploy, reads a list of files, writes one minified file, and the Worker puts it inside each page's `<style>`.

| File | Holds |
|---|---|
| `AUI/app-ui.css` (new, phase 0) | What `app-ui` needs beyond classes, moved out of `app/src/app/globals.css`: the checkbox and radio accent colour, the pointer cursor, `lv-shine` and `lv-indet`, the `[data-table-stack]` rules, the reduced-motion rule, `main[tabindex='-1']` with no ring. `globals.css` imports it right after `@levuche/ui/tokens.css`, so the dashboard looks the same |
| `app/buyer/src/buyer.css` | Below |
| `app/buyer/src/buyer.js` | The one script (1.4), served as `/buyer.js`. Written by hand, never bundled: a `.js` import would run as code when the Worker starts, where `document` doesn't exist |
| `app/buyer/src/assets.ts` | Exports `asset(url, build)`, **as written out in 40-infra 3.3**, which decides: one list of file names (`/buyer.js`, `/site.webmanifest`, the icons, `/share.png`), each with its type and cache. There is no `ASSETS` record and no `/assets/` path |
| `app/buyer/build-css.mjs` | As sites', plus one PostCSS step for `auto`, plus `copyFile('src/buyer.js', 'generated/buyer.js.txt')`; fails when the script is over 3 KB |
| `app/buyer/generated/buyer.css`, `buyer.js.txt` | Built. In `.gitignore` and ESLint's ignore list |
| `app/buyer/wrangler.jsonc` | The `Text` rules (css, svg, webmanifest, txt) and `Data` rules, in 40-infra 3.1. Test: `/buyer.js` and `/site.webmanifest` answer 200 with their types under `wrangler dev` |
| `app/package.json` | `buyer:css`: `node buyer/build-css.mjs`, run first by `buyer:build`, `buyer:deploy`, `buyer:deploy:dev` |

```css
/* app/buyer/src/buyer.css */
@import 'tailwindcss' source(none);
@import '@levuche/kit/theme.css';
@import '@levuche/kit/app.css';
@import '../../src/components/app-ui/app-ui.css';
@source './';
@source '../../src/lib/app-ui.ts';
@source '../../src/lib/button.ts';
/* one line for each file the views import: button, card, list-row, status, banner, empty-state,
   screen-state, field, choice, sub-menu, link, and 4.3's new ones; data-table/table and table-controls;
   levuche-logo, app-icons, and app/src/components/buyer-site/ */
:root { --font-inter: 'Inter'; --font-sora: 'Sora'; }
html { background: var(--lv-canvas); color: var(--lv-text); }
```

- **`auto` theme step.** After Tailwind, for each rule whose selector holds `[data-lv='dark']` or `[data-lv="dark"]` or `[data-lv=dark]`: put a copy right after it inside `@media (prefers-color-scheme: dark)`, with `dark` changed to `auto`. For each rule on `[data-lv='light']`, add the same selector with `auto`. This covers kit's tokens, shadows and every `dark:` class (used by the logo). Test: `buyer/src/auto-theme.test.ts` counts the same number of `--lv-*` names under `auto` as under `dark`, and checks `--lv-canvas` is #0D0E26 in the media copy.
- **Fonts.** Inter and Sora come from Levuche's own font host, with `catalogueFontFaceCss(['inter', 'sora'])` from `@levuche/ui` (`ui/src/system/font-catalogue.ts:300`; both ids are in the catalogue), called **in the build script**, which writes the rules into `buyer.css`. Node can't import ui's TypeScript from `node_modules` by itself; the script registers the hooks the unit tests use (`app/src/test/load-ui.ts`). The Worker itself never imports the catalogue. This fits the planned `font-src https://fonts.levuche.page`. Two preload links: Inter latin and Sora latin. If the host is down, the system font shows.
- **Import by file, never by the barrel**: `@/components/app-ui/button`, not `@/components/app-ui`. The barrel pulls calendars, sheets and toasts into the bundle and their classes into the CSS.
- **The missing-class trap.** `app/src/lib/app-ui.ts` holds most class names but no `className`, so sites' own check (`/className/`) would miss it. The buyer copy of that test, `app/buyer/src/stylesheet-sources.test.ts`, counts a file as drawing when it matches `/className|\b(?:bg|text|border)-(?:lv|app)-/`.
- Aim: `buyer.css` under 60 KB before compression. The build prints the size; over 80 KB it fails.

### 4.3 New components

Two places need the same parts: the seller's screens and buyer site (`app-ui`), and the order page (`@levuche/ui`, no script). They are **drawn twice, once in each set, from one shape of data**. The shapes live in `app/src/lib/selling/order-parts.ts` (phase 0, plain types and functions, no React), so the two drawings can't drift in meaning.

| Part | `app-ui` (file under `AUI/`) | `@levuche/ui` (file under `ui/src/molecules/`) | Phase |
|---|---|---|---|
| Timeline | `Timeline`, `timeline.tsx` | `OrderTimeline`, `order-timeline.tsx` | `Timeline` 1, `OrderTimeline` 3 (its one place is `RequestPanel`) |
| Deadline | `DeadlineLine`, `deadline-line.tsx` | `OrderDeadline`, `order-deadline.tsx` | 1 (pay the rest by, wait or cancel by; requests in 3) |
| Request | `RequestCard`, `request-card.tsx` | `RequestPanel`, `ui/src/organisms/order-help.tsx` | 3 |
| Levuche asks the seller | `LevucheAsks`, `levuche-asks.tsx` | none: `RequestPanel` shows Levuche's question to the buyer | 3 |
| Lists with no last page number | `CursorPager`, `DT/table-controls.tsx` | plain links | 1 |
| Asking for help | none: only buyers ask | `OrderHelp`, `RequestChoices`, `RequestForm`, same file | `OrderHelp` 1, the others 3 |
| Messages | `MessageThread`, `message-thread.tsx` | `OrderThread`, same file | 3 |
| Files to send | `FileDrop`, `file-drop.tsx` | `OrderFilePicker`, `order-file-picker.tsx` | 3. Proof for a bank goes through Stripe's own screen in phase 1 (SS-20) |
| Person | `PersonLine`, `person-line.tsx` | not needed: a buyer sees the seller's name in words | 1 |
| Money | `MoneyLines`, `MoneyLine`, `money-line.tsx` | `OrderPaid`, `order-paid.tsx` | 1 |
| Order number | `OrderNumber`, `order-number.tsx` | plain words "Order {number}" | 1 |
| Open things | `OpenItemsList`, `open-items-list.tsx` | none | 1 |
| Steps | `StepList`, `step-list.tsx` | none | 1 |
| Purchase | `PurchaseRow`, `purchase-row.tsx` | the row inside `BuyerAccount` (F9) | 1, 2 |
| Earnings | `EarningsTotals`, `earnings-totals.tsx` | `FanEarnings` stays (`app/src/components/fan-earnings.tsx`) | 2 |
| Errors in a form | `FormErrors`, `form-errors.tsx` | `FormErrors`, `form-errors.tsx` | 1 |
| What just happened | `Banner`, exists | `SiteNotice`, `form-notice.tsx` | 1 |
| Frame of the buyer site | `BuyerFrame`, `app/src/components/buyer-site/frame.tsx` (4.6) | none | 2 |
| Address to copy, script or not | `PlainAddress`, `plain-address.tsx` | as `[data-share-link]` in `page-account-view.tsx:187` | 2 |
| Whole-page messages | `ScreenState` exists | `PageNotice`, `ui/src/organisms/page-notice.tsx`, drawn by the app's `TroubleView` and `SiteClosedView` | 1 |
| Foot of a page with no creator's look | the frame's footer (4.6) | `LevucheFooter`, in `app/src/components/trouble-view.tsx` | 1 |

`app/src/components/order/*` (`paid-panel.tsx`, `help-panel.tsx` and the like, 10 §3) turn an order into the props of these parts. They draw no markup of their own.

Every new `app-ui` part gets: an entry in the gallery (`app/src/app/(app)/(main)/controls/controls-gallery.tsx`) with each state, light and dark; a line in `AUI/index.ts`; a node test of its logic; and the axe check through `controls.spec.ts`. Every new ui part gets a Storybook story and a line in ui's `CHANGELOG.md`. None takes an icon-only control.

#### Timeline (phase 1)

What happened to one order, in order. On SS-09 (part 10), SS-17. The creator version, `OrderTimeline`, is what stands inside "What was said" in `RequestPanel` (SB-05b); the order page has no other timeline.

```ts
type TimelineItem = {
  id: string; at: string | null;           // ISO; null for a step to come
  icon: StatusIcon; title: string;          // finished words, from selling-copy
  detail?: string; who?: string;            // "You", the teammate, the buyer
  state: 'done' | 'now' | 'next' | 'failed';
  href?: string; files?: { name: string; href: string }[];
};
<Timeline label="What happened" items={…} order="newest" | "oldest" zone="Europe/London" />
```

| Part | App | Creator page |
|---|---|---|
| Frame | `<ol>`, `aria-label`, `m-0 list-none p-0`, rows `gap-4` | same |
| Rail | 24 px column. Dot 24 px round, 14 px icon. Line 2 px between dots | 20 px column, dot 10 px, no icon |
| Dot, done | `bg-lv-primary text-lv-on-primary` | `bg-site-button` |
| Dot, now | `bg-lv-surface border-2 border-lv-primary text-lv-text` | ring of `border-site-button` |
| Dot, next | `bg-lv-surface border-2 border-lv-line-strong text-lv-text-3` | ring of `border-site-field-border` |
| Dot, failed | `bg-lv-danger text-lv-on-danger` | `bg-site-text`, icon `!` |
| Line | `bg-lv-line`; between two done steps `bg-lv-primary` | `bg-site-border` |
| Words | title `text-app-body-strong`; detail `text-app-body text-lv-text-2`; time and who `text-app-small text-lv-text-3` on one line after the title from 640, under it below | 16/600, 14, 14 `text-site-text-2` |

- Over 6 items: the first 3 and the last 2 show; the rest sit in `<details>` "Show {n} more". On the seller's page the same.
- Screen readers: each `<li>` reads title, then `<time datetime>`, then who. Times in a row are short, "8 Dec 2026, 3:00 pm". `state="now"` adds `aria-current="step"`. `next` starts with hidden "Not yet: ". `failed` starts with hidden "Failed: ". Dots are `aria-hidden`.
- A file taken: one row for the first download and one for the last (`downloadedFirstAt`, `downloadedLastAt`, 31 §4.6), "Downloaded presets.zip", never one row a time. Orders from before the fields have none.
- Empty: never shown with fewer than 2 items; the caller leaves it out.
- What a seller sees and a buyer mustn't (a teammate's name, a block, Levuche's notes) is dropped in `orderTimeline(order, reader)` in `order-parts.ts`, on the server, never by CSS. A test holds it.

#### DeadlineLine (phase 1)

One line that says by when, and how long is left. On SS-01, SS-03, SS-09, SS-16, SS-17, SS-20, SS-21, SB-05b, SB-06. In a table cell or a chip the date is short ("Answer by 24 Dec 2026"); in the line itself it is long.

`<DeadlineLine due="ISO" now={now} zone="…" verb="Answer" kind="day"|"bank" soonDays={2} paused={false} />`. Days come from `daysLeft` (2.5), so a line and its chip never disagree.

| State | When | Words | Look |
|---|---|---|---|
| far | more than `soonDays` left | "Answer by 24 December 2026, 6 days left" | clock icon, `text-lv-text-2` |
| soon | `soonDays` or less | "Answer by 24 December 2026, 2 days left" | clock icon, `text-lv-text font-semibold`, inside a `draft` chip on lists |
| today | same day in the reader's zone | "Answer today, before 6:00 pm, London time" | as soon |
| late | past, the same instant included | "Late by 3 days"; ran out earlier today: "The time ran out today, 6:00 pm, London time" | alert icon, `text-lv-danger font-semibold` |
| bank, any state above | `kind="bank"` | Always with time and zone: "Answer by 2 January 2027, 11:59 pm, London time, 8 days left". Under 24 hours: "Answer before 11:59 pm today, London time. {n} hours left", tone `fix` | as its state |
| over, bank | past | "The day to answer passed on 2 January 2027" | `text-lv-text-3`: nothing can be done |
| paused | clock stopped | "The 7 days wait until they answer" | pause icon, `text-lv-text-3` |

- Days are whole days in the reader's zone, never "1.5 days", never a ticking clock. "{n} hours left" is worked out when the page is drawn, rounded down, and never 0: under an hour it reads "Less than an hour left". The buyer never sees hours. `soonDays` is 2 for requests, 3 for bank disputes, 1 for a service order.
- Drawn as `<p>` with a real `<time datetime>`. No live region: it doesn't change while someone looks.
- The buyer reads the same date as time the seller has: "{seller} has until 24 December 2026".
- `OrderDeadline` in phase 1 draws two lines for the buyer: "Pay it by {date}" beside **Pay the rest** (`graceUntil`, M58), and "Tell us by {date}" over the choice to wait or cancel (M57). What happens after the day stands in the next sentence, never in small print.

#### RequestCard (phase 3)

One request on the order it belongs to. On SS-09, SS-17 (as the page's head), SB-05b.

`<RequestCard request={…} reader="seller"|"person" actions={…} />`

```
┌──────────────────────────────────────────────────────────┐
│ ↩  Asks for a refund                    [2 days left]    │  icon 18, heading, chip
│    Order 1A2B3C4D · asked 17 Dec 2026                    │  text-app-small
│                                                          │
│    “The file won’t open on my phone.”                    │  their words, quoted
│    ▤ screenshot.png (1.2 MB)                             │
│    Your rule: refunds within 14 days                     │  text-3
│    Answer by 24 December 2026, 2 days left               │  DeadlineLine
│    [ Say yes and refund ]  [ Ask something ]  [ Turn down ] │
└──────────────────────────────────────────────────────────┘
```

- `Card` with `<section aria-labelledby>`; heading level is passed (`2` on SS-17, `3` inside SS-09). Their words: `border-l-2 border-lv-line-strong pl-3 whitespace-pre-line`, `dir="auto"`, wrapped in `<blockquote>`.
- The card is a container of its own (`@container` on its content). Buttons sit in `flex flex-wrap gap-2`; under `@sm` (384 px of card) each is `w-full`. Never by the window's width: beside both menus and the list a card can be 430 px wide on a 1280 screen.
- Seller buttons in this order: one `primary` (say yes), any other yes as `secondary` ("Send it again", "Offer a new time"; which ones fit is 11 SS-17's table), `secondary` (ask), `danger` words (turn down). Each that holds a buyer's name has `wrap`. Buyer: one `secondary` "Take it back", and from day 7 one `primary` "Write to Levuche".
- **One press, one call** (M69): the yes and its refund, move or file go together, so there is no half-done state between two calls. "Try again" on `accepted_trouble` is the same button with the same props.
- States: each request key of 2.5; `sending` (`loading` on the pressed button, the others disabled); `trouble` (`Banner err` inside, reason in our words, **Try again** `primary`); a return that came back: **Refund {amount}** `primary`, **Turn the refund down** `danger`; `changed` (409: a `Banner info` on top with today's state, buttons redrawn); `done` (no buttons, the answer in words); viewer or editor sees no buttons and one line that says who can answer.
- On hold (a real dispute): `Banner info` inside the card, no money buttons. A bank's inquiry holds nothing: the buttons stay, and one line says "The bank is asking about this payment. A full refund usually ends it."

#### LevucheAsks (phase 3)

Levuche's question to the seller, and the private answer. It must not be mistaken for the box the buyer reads, so it is a panel of its own, above the talk, with its own button.

`<LevucheAsks note askedAt due sending? answered? composer />` on SS-17 and on SS-09's request part, drawn when C10's `can` holds `answer_levuche`.

| Part | Look |
|---|---|
| Box | `<section aria-labelledby>`, `bg-lv-brand-soft rounded-app-lg p-4`, `LevucheIcon` 18 and the title "Levuche asks you something" in `text-app-heading text-lv-on-brand-soft` |
| Question | `<blockquote>`, `text-app-body text-lv-on-brand-soft whitespace-pre-line`, then `DeadlineLine` |
| Who reads it | Bold, directly over the field: "{buyer} doesn’t see this or your answer." It is also the field's `aria-describedby` |
| Field, files | `TextArea` on `bg-lv-surface`, 2,000 letters, `FileDrop purpose="request"` |
| Button | `primary` **Send to Levuche**. The buyer's box below keeps **Send to {buyer}**, `secondary` while this panel stands, so the two never look alike |
| Answered | The panel folds to one line: "You answered Levuche on {date}", in `<details>` with the words |

Test: the two boxes post to different calls; the text typed in this one is found nowhere in the buyer's answer of C10.

#### The buyer's half of a request (phase 3, `OrderHelp` in phase 1)

All in `ui/src/organisms/order-help.tsx`, drawn without scripts in the creator's look, `--site-*` tokens only. The app's `OrderView` draws `OrderHelp`, `RequestPanel` and `OrderThread`; its new `HelpView` (`app/src/components/order-view.tsx`) draws `RequestChoices` and `RequestForm` at `/order/help`. Rows, order and words are SB-05 part K, SB-05a, SB-05b and SB-05c in 10; this is how they look.

| Part | Props | Look |
|---|---|---|
| `OrderHelp` | `heading, rule?, action?: { label, href }, contact?, id="help"` | `<section>`, `SiteHeading as="h2" size="sm"`, the refund rule in `text-site-text-2`, one `SiteLinkButton outline`, under it the seller's email in `select-all break-all` and their address. No card, no line: it is the last part of the page |
| `RequestChoices` | `choices: { key, label, hint?, href }[], closed: { key, label, text, ask? }[], live?` | `<ul>`, each row one link, `min-h-control px-4 py-3`, hairlines `border-site-border` between, corners `rounded-block-inner`, label 16/600, hint 14 `text-site-text-2`, chevron 18 at the end, `aria-hidden`. Focus ring inside the row. `closed` (from C10's `options.closed`): the same row with no link, no chevron, label in `text-site-text-2`, the reason under it in `text-site-text`, and "Ask a question" as `siteTextLink`. A choice never vanishes without a word. `live`: `RequestPanel` stands above and the choices about the same line are left out |
| `RequestForm` | `kind, lines?, reasons, rule?, deadline, values, errors, hidden, action` | `<form method="post" enctype="multipart/form-data">`, `gap-4`. Product line on top, words only (M85). Reasons are a `<fieldset>` with a `<legend>` and radios, `accent-site-button size-5.5`, each label `min-h-control flex items-center gap-3`. Several bought lines: checkboxes the same way. "When did it arrive?" is drawn for `problem` and `return` when no arrival is known, and hidden by CSS alone unless its reason is picked: `[data-arrived]{display:none}` and `form:has(input[name=reason]:is([value=damaged],[value=wrong_item]):checked) [data-arrived]{display:block}`, both inside `@supports selector(:has(*))`, so a browser without `:has` shows it always. It is never `required`; the server asks for it when one of the two was picked. `SiteTextarea` 5 rows, `maxlength` 2,000 with the limit as a hint. `OrderFilePicker`. The two lines about the 7 days and the money in `text-sm text-site-text-2` right above the button, `SiteButton solid fullWidth`, then "Not now" as `siteTextLink` |
| `RequestPanel` | `request, reader="person", actions, history` | `id="request"`, `<section aria-labelledby>`, `border border-site-border rounded-block-inner p-4`, a 3 px bar of `bg-site-button` at the start side only while it waits on the buyer. Bold line "You asked for …", state line in `text-site-text`, the last answer in a `<blockquote>` with `border-l-2 border-site-border pl-3`, `OrderDeadline` while a clock runs, buttons stacked under 640, then `<details>` "What was said" with `OrderTimeline`. `Badge` from `statusLook('request', …, 'person')` beside the bold line |
| `OrderThread` | `messages, composer?, older?, blocked?` | `id="messages"`, as `MessageThread` below, in the creator's tokens: mine `bg-site-surface-2 text-site-text` at the end side, theirs `border border-site-border` at the start side, up to 85% wide. The box is `SiteTextarea`, `OrderFilePicker` and `SiteButton`. Not ui's `MessageComposer`: that one makes a WhatsApp, text or mail link, has no form, and draws its box only once scripts run |

- States of `RequestPanel`: every request key of 2.5. `accepted_trouble` reads "{seller} said yes, but the refund didn’t go through yet", never "refunded"; before a refund has settled it "is being sent" (M70). Levuche's question stands in it like the seller's, signed "Levuche". `openedVia: 'system'`: no "You asked", no "Take it back". An unknown state (bold line and date only), folded to one line 30 days after `resolved`.
- States of `RequestForm`: as drawn · came back with errors (`FormErrors` on top, text and choices kept, "Pick your files again.") · window over (no form, the reason and "Just a question") · site closed (one line above, form works).
- Order of the solid button on the page is SB-05's rule: one solid in all. `RequestPanel` gets `solid` or `outline` from the page and never decides it.
- Tests: Storybook story per state, light, dark, auto; ui spec draws each with scripts off and submits it; no part shows a member's name other than the seller's.

#### SiteNotice (phase 1)

One line on top of a creator's page after something happened. `<SiteNotice tone="ok" | "problem" action?>`, in `ui/src/molecules/form-notice.tsx` beside `FormNotice`, which keeps its place inside forms.

- `flex items-start gap-2.5 border border-site-border rounded-block-inner p-3 text-site-text`, icon 18: `CheckIcon` for `ok`, `AlertIcon` for `problem`. No coloured fill: a creator's page has no green or red it can trust. The icon alone takes `text-site-danger` for `problem`.
- `ok` is `role="status"`, `problem` is `role="alert"`. **Both** have `tabindex="-1"` and `autofocus`, since the page was drawn afresh after a 303, and the page's title starts with the notice's words ("Your call has a new time. {title}"). Not on the confirming page: its two reloads (after 3 and 10 seconds, then a press on **Check again**) take no focus, and it draws no notice.
- Never together with `FormErrors`: one `autofocus` a page.
- One at a time, always the first thing in the column, above the heading. It comes from a word of a fixed list in the address (`done=`, `sent=1`), never from text in the address.

#### MessageThread (phase 3)

The talk on one order. On SS-09, SS-17, SS-19, SB-05c, SB-37 (the list links into the order).

`<MessageThread label="Messages with Ana" messages={…} me="seller" composer={…} older={href|null} />` · message: `{ id, at, by: 'me'|'them'|'levuche'|'system', name, text, files, state?: 'sending'|'sent'|'read'|'failed' }`

| Part | Spec |
|---|---|
| List | `<ol>`, oldest first, newest at the bottom. No inner scrolling: the page scrolls. The last 30; "Show older" is a link above |
| Bubble, theirs | Left, `bg-lv-surface border border-lv-line rounded-app-lg p-3`, up to 85% wide, 68 characters |
| Bubble, mine | Right, `bg-lv-surface-2`, no border. Never amber or navy: long words on a strong colour tire the eye |
| Levuche's | Full width, `bg-lv-brand-soft text-lv-on-brand-soft`, "Levuche" in bold |
| System line | Centred `text-app-small text-lv-text-3`, no bubble: "You refunded $20.00" |
| Over each group | Name and time, `text-app-small text-lv-text-3`. A new group on a change of person or after 10 minutes. A day line "8 Dec 2026" on a new day |
| Words | `whitespace-pre-line break-words`, `dir="auto"`. Links become links only when https; they open a new tab with `rel="noopener nofollow ugc"`. No HTML, ever |
| File | A row: type icon, name, size, "Download". "Checking this file" while it's scanned, no link. Refused: "We couldn’t accept this file" |
| Files, limits | Up to 5 on a message, 25 MB together (M39) |
| Writing | `TextArea` (3 rows, grows to 8 with `field-sizing: content`), count from 1,800 of 2,000, `FileDrop`, `Button primary` "Send". Under the box the line about who can read it |
| Keys | Enter makes a new line. Ctrl or Cmd with Enter sends (app only). The hint says so beside the button |
| New ones | Seller: the server action answers with the new list; a focus on the tab asks again; nothing polls. Buyer: a sent form answers `303` back to `#messages`, and the page shows "Sent" in a `role="status"` line |
| Screen reader | `<section aria-label>`; each `<li>`: hidden "{name}, " then words, then `<time>`. The seller's list has `role="log"` and `aria-live="polite"` |
| Failed | The words stay in the box, "Not sent." and "Try again" |
| Blocked, closed, deleted buyer | No box; one line that says why (50-messages.md) |

The creator version is `OrderThread`, above.

#### FileDrop and OrderFilePicker (phase 3)

- **Base, and all there is without a script:** `<label>` "Add a picture or file (optional)", a real `<input type="file" multiple accept="…">`, and the limits as a hint tied with `aria-describedby`: "Up to 5 files, 25 MB together. Pictures or PDF." (M39) The input is drawn at 44 px and full width, its own button left as the browser draws it.
- **App, with script:** a box, 1 px dashed `border-lv-line-strong`, `rounded-app-lg`, `p-4`, icon, "Drop files here or **choose them**". The whole box is the input's label. Dragging over: `border-lv-primary bg-lv-surface-2`.
- Under it a list: name (cut in the middle, end kept), size, `Progress` while it goes up, then "Ready". "Remove" is a `ghost sm` button with `aria-label="Remove {name}"`. After Remove, focus goes to the next file's Remove, else to the input.
- Errors sit under the list with `role="alert"`, one line a file: too big, too big together, wrong kind, more than 5, empty, refused by the scan, upload failed with "Try again". Others keep going.
- Props: `name, max = 5, maxBytesTogether = 25 MB, accept, purpose: 'request' | 'message' | 'evidence', onReady(ids)`. JPG, PNG, WebP, HEIC, PDF. `evidence` (PDF, JPG, PNG) is kept for a form of our own to a bank, which isn't in this plan (M10).
- Sending waits until every file is Ready or removed; the send button says "Waiting for files" and stays enabled to explain why, with `aria-disabled`.

#### PersonLine (phase 1)

`<PersonLine name email? sub? href? size="md"|"lg" anonymous? />`. `Avatar` with initials (28, or 40 for `lg`), name `text-app-body-strong`, under it email or `sub` in `text-app-small text-lv-text-3`, both cut with an ellipsis at narrow widths but whole on one's own page (`size="lg"` wraps, `break-all` on the email). With `href` the name is the link and its 44 px row the target.

- No name: the email is the title. No email either: "Guest". Name removed on request: "Deleted account", a `block` icon in the avatar, no link.
- `data-clarity-mask="true"` on every use. The avatar is `aria-hidden`.

#### MoneyLines and MoneyLine (phase 1)

`<MoneyLines label="What was paid">` is a `<dl>`; `<MoneyLine label value hint? kind="line"|"total"|"back"|"muted" />` one `<div>` with `<dt>` left and `<dd>` right in `tabular-nums`.

| Kind | Look |
|---|---|
| line | `text-app-body`, value `text-lv-text`, `min-h-7` |
| total | hairline above, `text-app-body-strong` |
| back | value with "−" and the word in the label, "Refunded, 9 Dec 2026" |
| muted | `text-app-small text-lv-text-3`, for "Included tax" |

- Order for a buyer: lines, discount, shipping, tax, **Total paid**, refunds, what's left to pay. For a seller, after a gap of `gap-4`: Levuche fee, Stripe's card fee (about), fan's share, **You get about**.
- Amounts come finished from `formatMoney(amount, currency, { code, minus })` (4.9): always the currency's digits ("$20.00", "¥1,000"). `formatPrice` (`app/src/lib/billing.ts:136`) drops the cents of a whole amount, so it is for price tags only. Two currencies on one page: a plain sign, then the code, on every amount: "$20.00 CAD", "$9.00 USD". One currency: "CA$20.00". Never added together.
- A refund's line has a hint "of which tax {tax}" when tax was in it (31 §4.6). Not settled yet: label "Refund being sent", kind `muted`, not counted in what's left.
- `hint` sits under the label, `text-app-small`.
- Creator page: `OrderPaid` (`ui/src/molecules/order-paid.tsx`) is the same `<dl>` in `border border-site-border rounded-block-inner p-4`, headed "What you paid". Props: `lines, soldBy, invoice, receipt?, policies`. Under the sums, in this order: `soldBy`, small lines in `text-site-text-2` with the legal or business name and the address the order keeps (`sellerAtSale`, M76), only what is set; the invoice; the policy links.
- `invoice` is `{ kind: 'download', href }` for the first 24 hours, or when the reader is signed in, else `{ kind: 'email', action, emailMasked }` (M64): a form with one text button "Email me the invoice" (`siteTextLink` look, `min-h-control`), with a hint that names the masked address. The part never decides which; `OrderView` does.

#### OrderNumber (phase 1, F25)

`<OrderNumber id href? />`: `<span className="text-app-label text-lv-text-2 font-mono tabular-nums">` with `orderNumber(id)`. Read out as "Order", hidden, then the number. Never the long id: staff find an order by these 8 letters and the site's address (C39), and a "Write to Levuche" form carries the whole id in a hidden field, not on screen. With `href` it's an `AppLink`.

#### OpenItemsList (phase 1)

What still waits before something can happen. Two shapes of one part: `as="links"` for "To do" on SS-01 and SS-03 (the whole row is the link, drawn with `ListRow`, `tone` on the icon, no button), `as="actions"` for SS-21, SS-22, SS-25 and SB-36 (below).

`<OpenItemsList as items={{ key, icon, tone?, title, detail?, count?, href?, action?, due?, blocking? }[]} total? done={…} />`

- A `Card` with rows split by hairlines, each `min-h-13`: icon 18 in `text-lv-text-3`, title `text-app-body-strong`, `detail` or `DeadlineLine` under it, and a `secondary sm` `ButtonLink` on the right ("Send", "Answer"). Below 640 the button goes under the words, full width. Only the button is the link, so its name is `aria-label="{action}: {title}"` when the word alone isn't enough.
- **Order**: `as="links"` draws the rows as they come: C47 sorts by SS-01's order of kinds, then by day, and cuts after sorting; the part never sorts again, or "Your site can’t take orders" could be cut off. `as="actions"`: late, nearest date, `blocking`, the rest. At most 5 on SS-01 with "See all {n}"; {n} is C47's `total`.
- A row nobody can press ("$12.40 still to reach your bank", a fan with no PayPal email): no `href`, and "Nothing for you to do" in `text-lv-text-3` where the button would stand.
- Rows are read whole: `ListRow wrap` (4.4), nothing cut.
- SB-36's page of files to save (`/account/delete/files`) is `as="actions"` too: title the file, detail "{product} · {seller}", button "Download".
- `blocking` rows carry a `draft` chip "First".
- Empty: SS-21 and SB-36 show the `done` line with a check. SS-01 and SS-03 leave the whole card out.
- `<ul aria-label="To do">`. Counts are in the title ("3 orders to send"), not only in a badge.
- Can't load: `Banner err` in its place, and the action it guards (Close) is off with the reason said, because closing blind is worse than waiting.

#### StepList (phase 1)

The steps of Start selling (SS-02). It replaces the hand-made list at `SEL/setup/page.tsx:92-150` and fixes F4.

`<StepList steps={{ key, title, state: 'done'|'now'|'open'|'later', summary?, children? }[]} />`

- `<ol>`. Marker 24 px (32 for `now`), round: done `bg-lv-success text-lv-surface` with a check; now `border-2 border-lv-primary text-lv-text` with its number; later `border border-lv-line-strong text-lv-text-2`.
- Only the `now` step is open, in a `Card`; done ones show their summary and a "Change" `ghost sm` link.
- `aria-current="step"` on `now`; done starts with hidden "Done: "; later with hidden "Later: ".
- Focus moves to the new open step's title (`tabindex="-1"`) after one is finished.
- `later` steps that can be started early (products as drafts while Stripe checks, 11 SS-02) take `state: 'open'`: drawn as `later`, with a `secondary sm` link in its row.
- `StepList` replaces the list drawn by hand in `SEL/setup/page.tsx`. `StartStep` is a type (`app/src/lib/selling/start-selling.ts:54`), not a part, and stays.

#### PurchaseRow (phase 2)

One order on SB-31; its twin on SB-09 is ui's row.

```
from 640                                                                  phone
┌─────────────────────────────────────────────────────────────────────┐   ┌──────────────────────────────┐
│ ┌────┐ Lightroom presets, volume 2                    [On its way]  │   │ ┌──┐ Lightroom presets, …    │
│ │ ⤓  │ Sam Lee · 8 Dec 2026 · $20.00            Get your files  ›   │   │ │⤓ │ Sam Lee                 │
│ └────┘                                                              │   │ └──┘ 8 Dec 2026 · $20.00     │
└─────────────────────────────────────────────────────────────────────┘   │ [On its way] Get your files ›│
                                                                          └──────────────────────────────┘
```

`<PurchaseRow title kind boughtAt total seller standing href open more? closed? />`

- One list, newest first, not grouped by seller (SB-31): the seller's name stands on every row, with "Closed" in small text after it when the site is closed. "and 2 more" follows the title when the order holds several things.
- Leading square 40 px: the **seller's** picture from STORES (`Avatar square src`, `alt=""`), else the kind's icon in `bg-lv-surface-2 text-lv-text-2`. No picture of the product (M85): BuildBase's order has none. On SB-09 every row is the same seller, so there it is always the kind's icon. Kinds: download, service order, call, shipped, tip, membership, course, ticket, other.
- The whole row is one link: the title is an `<h2>` in `text-app-body-strong` holding the `<a>`, stretched over the row with `after:absolute after:inset-0`. Two lines at most, then an ellipsis; `overflow-wrap: anywhere`. Hover `bg-lv-surface-2`; the ring goes round the row.
- Chip from `mainStatus(orderFacts(order), 'person', now, zone)` and `statusLook`, none when simply paid. Money by `formatMoney`, "$20.00", or "Free". Date by `buyerDate(…, { style: 'short' })`.
- What opens stands in words with a chevron ("Get your files", "Track it"), `text-app-label text-lv-link`, no button in the row. The link's name says it all: "{product}, from {seller}, {date}, {price}, {chip}. {action}".
- All rows in one `Card` as a `<ul>`, hairlines between, each at least 64 px. Never a card in a card, never a card a row. One file, `AUI/purchase-row.tsx`; `buyer-site/purchases.tsx` only draws the list.
- The list can't load: `EmptyState kind="error"` in its place, never an empty list. Pictures and links missing (`STORES` is out): initials and names stay.

#### EarningsTotals (phase 2)

`<EarningsTotals totals={{ currency, held, ready, paid, next: { amount } | { why } | null }[]} />`: per currency one row of three `Metric`s in `grid grid-cols-1 gap-3 sm:grid-cols-3`, each in a `Card tight`: Held, Ready to pay, Paid. **Paid is everything ever paid**, so the totals equal the sum of the program cards; a year's sum stands only on SB-33b. The hint under Ready follows C15's `nextPayout`: with an amount "{amount} goes out in the next payment, usually within a day."; `below_minimum` "Each seller pays once you reach their least amount. See below."; every other `why`: no hint, the banner says it. Several currencies: one row each, the currency's name as an `<h3>`, never a sum. "You owe" (less than nothing) shows as a `Banner warn` above, not as a red number. Numbers use `formatMoney`, with codes when there are several currencies.

#### FormErrors (phase 1, fixes D35), one in each set

`<FormErrors problems={{ field: string, text: string }[]} />` on top of a form that came back. In `app-ui` it has the `Banner err` look; in ui (`ui/src/molecules/form-errors.tsx`) `border border-site-border rounded-block-inner p-4` with an 18 px `AlertIcon` in `text-site-danger`. A title (`common.fix` in 50-messages), then a list of links to `#{field}`, each with that field's own words. `tabindex="-1"`, `autofocus`, `role="alert"`. The page's `<title>` starts with "Fix this: " (`common.fixTitle`). Each field also shows its own error. Typed values stay.

- **The links need real ids.** ui's `Field` makes an id by itself when none is given (`ui/src/molecules/field.tsx:74`), so a link to `#email` would go nowhere: every field on a form with `FormErrors` gets `id={name}` (name and email in `BuySummary` have none today, `ui/src/organisms/checkout.tsx:1115`). A group of radios or checkboxes has the id on its `<fieldset tabindex="-1">`.
- Test: for each form, every `href` of the summary finds one element that can take focus.

#### PlainAddress (phase 2)

The whole address in `border border-lv-line rounded-app-md p-3 break-all select-all`, with "Press and hold, or select it, to copy." and a `secondary` "Copy" button that is `hidden` until `/buyer.js` runs; after a press it reads "Copied" for 2 seconds and says so in a `role="status"` line. On SB-33.

#### PageNotice (phase 1): error and empty pages on creator addresses

`<PageNotice kind title body actions? reference? logo? theme? footer? headingLevel=1 />`, drawn inside `CreatorPage frame="column"`, so it takes the creator's look or `LEVUCHE_PAGE_THEME`. Two thin views in the app choose the words and links and hand them over: `TroubleView` (`app/src/components/trouble-view.tsx`, SB-12) and `SiteClosedView` (`app/src/components/site-closed-view.tsx`, SB-11, always in `LEVUCHE_PAGE_THEME`). `LevucheFooter`, in the first file, is the footer when there is no snapshot: Terms · Privacy · Cookie policy · Buying from a creator · Help · Report this site (the last only when the site's handle is known, to SB-14). One list, the same in 10 §1.1 and 50 §5.1; `text-sm text-site-text-2`, each link `min-h-control`, centred, wrapping.

- One column: optional logo, icon 24 in `text-site-text-2`, `SiteHeading as="h1" size="lg"`, `SiteText` (up to 60 characters a line), then one `SiteLinkButton solid` and at most two text links, each `min-h-control`. Left aligned like the order page. Not centred on the screen, so it doesn't jump when the page reloads.
- `reference` for 503 only: "If you write to us, give this code: {code}", `select-all`.
- With no creator look, the logo is `LevucheIcon` and the word in `text-logo text-site-text`, not `logoClasses`, because `text-lv-brand` is invisible in dark there.
- `error` kinds have `role="alert"`; the others none.
- It replaces `Missing` (`app/sites/src/render.tsx:300`) and the bare answers at `app/sites/src/serve.ts:871-893` and `:1009-1021`.
- `busy` takes `check?: ReactNode`: the one case with a frame of somebody else's in it, Turnstile over a checkout limit (C38), in a box 300 x 65 with a line above it that says why; without scripts the line says how long to wait. Its own words and address are SB-12's.
- `503` and `429` keep `Retry-After`. The page must draw with **no call to BuildBase or D1**: it takes only what the Worker already holds, else `LEVUCHE_PAGE_THEME`.

| Kind | Status | Icon | Main action | Also |
|---|---|---|---|---|
| bad-request | 400 | alert | Back to the page | |
| refused | 403 | block | Back to the page | Your purchases |
| not-found | 404 | search | Go to the home page | Your purchases |
| method | 405 | alert | the same address, as a link | |
| busy | 429 | clock | Try again | |
| wrong | 500 | alert | Try again | |
| down | 502, 503 | alert | Try again | Write to the seller, when known |
| offline, paused | 404 | store | See your purchases, when the site ever sold | Report this page |
| closing, closed | 410, from the first press of Close (M30) | store | See your purchases | Write to the seller, Report this page |
| removed, never sold | 410 | store | none | Report this page |
| order-link-wrong | 404 | search | Sign in to see your purchases | |

`/order…`, `/access`, `/account` and a policy's address of a closing or closed site keep answering 200 and never draw this page (30-api C42). On the buyer site and in the dashboard the same kinds use `ScreenState`: `error` for 400, 405, 429, 500, 503; `no-access` for 403; `no-results` for 404.

### 4.4 Existing parts to use, and how

**Levuche look**, from `@/components/app-ui` (dashboard) or by file (buyer site)

| Need | Part | Props that matter | Rule |
|---|---|---|---|
| Action | `Button`, `ButtonLink` (`button.tsx`) | `look`: `primary, secondary, ghost, danger, danger-fill`; `size`: `sm, md, lg`; `loading`; `done`; `icon`; new `wrap` | `wrap` on every button that holds a name (below). Verb first. `outline` and `quiet` are old names, not used (F23) |
| Icon alone | `IconButton`, `IconLink` (`app/src/components/icon-button.tsx`) | `label` needed; `tip`, `icon` | Dashboard only |
| Fields | `TextField`, `TextArea`, `SelectField` (`field.tsx`) | `label, optional, hint, error, valid, count, prefix, suffix, checking` | Say "(optional)", never a star. An error says the fix |
| Choices | `Checkbox`, `Radio`, `Switch` (`choice.tsx`) | `label, hint` | A switch saves at once; a checkbox waits for Save |
| One of a few | `SegmentedControl` (`tabs.tsx`) | `label, options, value, onChange` | 2 to 4 options |
| Tabs | `Tabs`, `TabPanel` | `idBase` | Inside one record, never for navigation |
| Section menu | `SubMenu` (`sub-menu.tsx`) | `groups, current, count` | Beside the content from 1024; a row that scrolls below |
| Card, number | `Card`, `CardHeader`, `Metric` (`card.tsx`) | `tight`, `level`, `change` | Never a card in a card |
| List row | `ListRow`, `Avatar` (`list-row.tsx`) | `href, leading, title, detail, time, unread, selected`; new in phase 1 `wrap, chip, tone`; in phase 3 `quote, unreadWord` | To do, latest orders on SS-03, Inbox, Buyers search, Sellers. Code below. `Avatar` gains `src?` (phase 2): the picture with `alt=""`, initials when it's missing |
| Status | `StatusChip`, `CountBadge`, `FilterChip` (`status.tsx`) | `tone` only from `statusLook` | One chip in a row. The chip gets `max-w-full`, its words a `<span className="truncate">`, as a last guard: `shortName` keeps them under 40 letters before that |
| Table | `DT/`: `Table` with `stack`, `TableFrame`, `TableHeader`, `TableRow`, `TableHead`, `TableCell label numeric`, `TableSortHead`, `TableSearch`, `TableFilters`, `TablePagination`, `TableEmpty`, `TableLoading`, `TableBulkBar`, `OpenRow`, `RowActions` | `TableSearch` gains `labelShown` (its label is `sr-only` today, `DT/table-controls.tsx:55`): SS-08, SS-16 and SS-18 use it. `TableFilters` takes `count: number \| string`, so "1,000+" fits | State in the address `?q=&state=&page=&sort=`. 25 rows. Every row has a real link or button. Lists BuildBase had before keep `TablePagination`; new ones answer `{ docs, next }` (M86) and use `CursorPager` (below) |
| Dialogs | `ConfirmDialog`, `Dialog`, `DialogActions` (`dialog.tsx`), `Sheet` (`app/src/components/sheet.tsx`) | 420, `wide` 560, `side` 400, `detail` 704, `detail broad` 90% | One order is a page now (SS-09), so `detail broad` is left for products only |
| BuildBase's form in a sheet | `FormSheet` (`app/src/components/form-sheet.tsx`) | `id, title, open, onClose` | Not modal, or its lists don't open |
| Message on top | `Banner` (`banner.tsx`) | `tone: info, warn, ok, err`, `title`, `action` | One on a screen: `mostUrgent()` |
| Result of a press | `useToast().show()` (`toast.tsx`) | `tone, detail, action` | Dashboard only. Errors stay until closed |
| Nothing there | `EmptyState`, `ScreenState` | `kind`, `actions`, `reference`, `headingLevel` | 4.5 |
| Loading | `useSkeleton`, `Skeleton`, `Spinner`, `Progress` (`loading.tsx`) | | Nothing for 300 ms, then at least 400 ms. Never on the buyer site: its pages come finished |
| Tooltip | `Tip` (`tooltip.tsx`) | `label, side, keys` | Dashboard only. Never the only place a fact is said |
| Dates | `DateField, DateRangeField, TimeField, DateTimeField, Calendar` | | Monday first |
| Copy | `CopyAddress` (`app/src/components/copy-address.tsx`) | `compact, share` | Dashboard only |
| One press, server form | `PressOnce` (`app/src/components/press-once.tsx`) | `busy` | For every money action |
| Selling frame | `SellingFrame`, `SetupPending`, `CantCheck` (`SEL/screen.tsx`) | `tab, actions, wide` | Every selling screen |
| Title bar | `ScreenHeader`, `TopBarActions` (`screen-header.tsx`) | | One display title |
| Time | `LocalTime` (`app/src/components/local-time.tsx`) | `iso, style` | Dashboard. Buyer site: `whenWords(iso, zone)` on the server, new in `ui/src/system/dates.ts` (4.9) |

Dates in one place, two lengths. Short, "8 Dec 2026", in tables, lists, rows and chips: `formatDay(day)` (`app/src/lib/app-dates.ts:226`). `tableWhen` (`app/src/lib/table.ts:117`) gives "Today, 14:02" and "Mon, 9:40" for the last week, then "3 Dec" **without a year** while it is this year's. Lists of orders and money need the year always: `tableWhen` takes a last argument `{ year?: 'always' }`, set on SS-03, SS-08, SS-14, SS-18 and SS-19. Long, "8 December 2026", in sentences, headings and emails: `formatDay` gains the style `'sentence'` (its `'long'` adds the weekday and stays for screen readers), `LocalTime` gains `style="sentence"`. Buyer pages use `buyerDate` (4.9). Date columns are `whitespace-nowrap` and at least 7.5rem.

**`ListRow`, new code** (phase 1; the props of phase 3 can go in with it, nothing uses them yet). Without the new props a row looks as today.

```tsx
const rowTone: Record<ChipTone, string> = {
  fix: 'text-lv-danger', draft: 'text-lv-accent-strong', ok: 'text-lv-success', live: 'text-lv-success',
  info: 'text-lv-link', plain: 'text-lv-text-3',
};
export function ListRow({
  href, leading, tone, title, detail, quote, time, chip,
  wrap = false, unread = false, unreadWord = 'Unread', selected = false, className,
}: {
  href?: string; leading?: ReactNode;
  /** Colours the icon in `leading`. The words still say what it is. */
  tone?: ChipTone;
  title: ReactNode; detail?: ReactNode;
  /** What someone wrote: one line, cut. */
  quote?: ReactNode;
  time?: ReactNode; chip?: ReactNode;
  /** Title and detail are read whole. For rows that tell someone what to do. */
  wrap?: boolean;
  unread?: boolean; unreadWord?: string; selected?: boolean; className?: string;
}) {
  const line = wrap ? 'block [overflow-wrap:anywhere]' : 'block truncate';
  const body = (
    <>
      {unread ? <span aria-hidden className="bg-lv-primary size-2 shrink-0 rounded-full" /> : null}
      {leading ? <span className={cn('flex shrink-0', tone && rowTone[tone])}>{leading}</span> : null}
      <span className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1">
        <span className="min-w-0">
          <span className={cn('text-app-body text-lv-text', line, unread ? 'font-semibold' : 'font-medium')}>
            {unread ? <span className="sr-only">{unreadWord}: </span> : null}
            {title}
          </span>
          {detail ? <span className={cn('text-app-small text-lv-text-3', line)}>{detail}</span> : null}
          {quote ? <span className="text-app-small text-lv-text-2 block truncate">{quote}</span> : null}
        </span>
        {chip || time ? (
          <span
            data-row-end
            className={cn(
              'text-app-small text-lv-text-3 flex max-w-full min-w-0 flex-wrap items-center gap-x-3 gap-y-1',
              chip && 'col-span-2 @min-[25rem]/row:col-span-1 @min-[25rem]/row:justify-end'
            )}
          >
            {chip}
            {time}
          </span>
        ) : null}
      </span>
    </>
  );
  const classes = cn(
    '@container/row font-app text-lv-text-2 rounded-app-md relative flex w-full items-center gap-3 px-3 no-underline hover:bg-lv-surface-2 focus-visible:outline-lv-focus focus-visible:outline-2 focus-visible:outline-offset-2',
    detail || quote ? 'min-h-13 py-2' : 'min-h-9 pointer-coarse:min-h-11',
    selected &&
      "bg-lv-surface-3 hover:bg-lv-surface-3 before:bg-lv-primary before:absolute before:inset-y-1 before:start-0 before:w-0.5 before:rounded-full before:content-['']",
    className
  );
  // the link or the div below stays as it is, with AppLink (4.1)
}
```

- Under 400 px of row the chip stands under the words, from 400 at the end of the first line. The chip is drawn once; only the grid moves it.
- To do: `wrap`, `tone`, `leading` the kind's icon. Inbox: `chip`, `quote`, `unreadWord="New"`, `selected`. Sellers, latest orders: `chip`, `time`.
- Two rows of the same height aren't promised once `wrap` is on. No list lines rows up across columns.
- Test, unit: the markup without new props equals today's but for the wrapper; `unread` with `unreadWord="New"` reads "New: ". Test, `controls.spec.ts` at 320 and 1280: a title of 60 letters without a space with `wrap` isn't cut and doesn't widen the page; the chip sits under it at 320.

**`Button` and `ButtonLink`, `wrap`** (phase 0). `buttonBase` (`app/src/lib/app-ui.ts:172`) holds `shrink-0` and `whitespace-nowrap`, and `buttonSizes` a fixed height, so a name of 100 letters widens a phone's page. The one-line classes leave `buttonBase`, and `buttonClasses` puts one of two sets back. Nothing is overridden by order, so it doesn't lean on how `cn` merges.

```ts
// app/src/lib/app-ui.ts: buttonBase without 'shrink-0' and 'whitespace-nowrap', and
export const buttonOneLine = 'shrink-0 whitespace-nowrap';
export const buttonWrapped = 'min-w-0 max-w-full shrink whitespace-normal text-center [overflow-wrap:anywhere]';
export const buttonSizesWrapped: Record<ButtonSize, string> = {
  sm: 'min-h-app-control-sm rounded-app-sm px-2 py-1 text-app-small font-medium',
  md: 'min-h-app-control rounded-app-md px-3 py-1.5 text-app-label',
  lg: 'min-h-app-control-lg rounded-app-md px-4 py-2 text-app-body font-medium',
};
// app/src/lib/button.ts
export function buttonClasses(look: ButtonLook = 'primary', className?: string, size: ButtonSize = 'md', wrap = false) {
  return cn(...buttonBase, wrap ? buttonWrapped : buttonOneLine, (wrap ? buttonSizesWrapped : buttonSizes)[size],
    buttonLooks[lookOf(look)], className);
}
```

- `Button` and `ButtonLink` take `wrap?: boolean` and pass it on; `Button`'s inner `<span>` gets `min-w-0`. `button.test.ts` joins the same parts, so it changes with it; the classes of a button without `wrap` stay the same set.
- `wrap` is needed on every button or button link whose words hold a name: **Visit {seller}**, **Continue to {seller}**, **Write to {seller}**, "Refund {buyer}", "Send to {buyer}", "Say yes to {name}". The whole name is shown: `shortName` is for chips only.
- Creator pages: `SiteButton` wraps already (`min-h-control`, no `whitespace-nowrap`, `ui/src/atoms/button.tsx:67`), but a name with no space still runs out: `siteButtonClasses` gains `max-w-full text-center [overflow-wrap:anywhere]` (phase 0, with F5).
- Test: lint rule 16; `layout.spec.ts` draws SB-31, SB-32, SB-37, the "Continue to {seller}" page, SS-09 and SS-17 with a name of 60 letters and no space, at 320 and 390.

**`CursorPager`** (`DT/table-controls.tsx`, phase 1), for lists that answer `{ docs, next }`: SS-08, SS-16, SS-18, SS-20's list.

`<CursorPager noun="orders" newestHref={string | null} olderHref={string | null} />`: a `<nav aria-label="Pages">` with two `ghost` links, "Newest" (only when the address has `after`) and "Older {noun}" (only when `next` came), `rel="next"` on the second, 44 px on touch. Neither: nothing is drawn. No "of 412", no page number, no "Newer": the browser's Back does that. Counts on filters read "1,000+" from 1,000: `countUpTo(n)` in `app-ui.ts`, `n >= 1000 ? '1,000+' : String(n)`. `/purchases` keeps "Newer purchases" and "Older purchases" as SB-31 draws them.

**Creator look**, from `@levuche/ui`

| Need | Part |
|---|---|
| Page | `CreatorPage` with `frame="column"` |
| Buttons, links | `SiteButton`, `SiteLinkButton` (`solid, outline, soft, text`; `sm, md, lg`; `fullWidth`, `loading`), `SiteLink`, and `siteTextLink`, the one class for a text link (F11) |
| Words | `SiteHeading`, `SiteText`, `Badge` (`soft`, and `solid` for a strong status, F10), `SiteDivider`, `RichText` |
| Fields | `Field`, `SiteInput`, `SiteTextarea`, `FormNotice`; new `FormErrors`, `SiteNotice` |
| Buying | `BuySummary`, `BuyTimes`, `DiscountCode` |
| Order | `OrderSummary`, `OrderCancel`, `OrderMove`, `OrderShipping`, `OrderAnswers`, `OrderNote`, `OrderBalanceForm`; new `OrderPaid`, `OrderHelp`, `RequestChoices`, `RequestForm`, `RequestPanel`, `OrderThread`, `OrderTimeline`, `OrderDeadline`, `OrderFilePicker` |
| Sign-in and purchases | `AccessRequest`, `BuyerAccount`, `SubscriptionManage`, `MembersArea` |
| Contact | `CheckoutContact`, `OrderContact` (`app/src/components/seller-contact-lines.tsx`) |

The new order parts go into `OrderView` (`app/src/components/order-view.tsx`), in the order SB-05 sets. `OrderSummary` keeps its own parts; it already takes `returnForm` as a place for the way to send something back.

**Parts the screen files name that exist and keep their look.** Nothing here is redrawn; a change is only what its row says.

| Set | Parts | Change |
|---|---|---|
| ui, buying | `ProductHead`, `BackLink`, `BookingTime`, `AmountBox` (`ui/src/organisms/checkout.tsx:650, 608, 163, 1311`), `BuyDepositLine` (`ui/src/molecules/buy-details.tsx:368`), `SlotPicker` (`ui/src/organisms/slot-picker.tsx:51`) | F11 on lone links, F12 on errors |
| ui, order | `OrderPlan`, `TicketCode` (same `checkout.tsx:1697, 1847`), `AddToCalendar` (`ui/src/molecules/add-to-calendar.tsx:33`), `ShipmentStatus` (type, `ui/src/index.ts:1328`) | `ShipmentStatus` gains `failed`: bold word, `AlertIcon`, no colour. `OrderShipping` gains `showItems` (SB-05) |
| ui, courses, phase 5 | `CourseOutline`, `LessonPage` (`ui/src/organisms/course-area.tsx:238, 469`) | none |
| App views on creators' addresses | `BuyView`, `PickTime`, `OrderView`, `ChangeView`, `BuyerAccountView`, `ProgramView`, `SiteFooter` (`app/src/components/`) | F18, F19; the new parts of 4.3 |
| BuildBase SDK in the dashboard | `SellerHome`, `SellerStats`, `SellerStripeFrame`, `SellerTaxChoice`, `ShippingRatesEditor`, `ItemEditor`, `DeleteAccountSection`, `SlotPicker` | Colours by 6.1 only, Stripe's by 6.2. `SellerBookings` goes (SS-11 is drawn with `app-ui`) |
| App, Selling | `SellerFigures`, `TermsChange`, `WaitingRequests`, `DownloadFiles`, `DownloadFilesOf`, `NewCall`, `ServiceSetup`, `SellerContactForm`, `BuyForm`, `BuyButton`, `NoPagesYet` | F20 on their errors. The steps drawn by hand in `SEL/setup/page.tsx` become `StepList`; `OrderDetail` (a sheet) becomes the page SS-09; `SellerCalls` becomes the list of SS-11 |

`BuyerNews`, `StoreDirectory` and `StoreDoor` are Worker entry points (40-infra 1.6), and `ToDoKind` is a type: none of them is drawn.

### 4.5 Empty and error states: one table

`EmptyState` keeps its four kinds. No new kind; the cases below map onto them.

| Case | Kind | Where it draws | Actions | Role |
|---|---|---|---|---|
| First use | `first-use`, with `preview` of two faded rows where it helps | In the content, `py-12` | one `primary` | none |
| Can't use it yet | `first-use` in a dashed card (as `SetupPending`) | same | "Carry on" `primary` | none |
| Filter or search finds nothing | `no-results` through `TableEmpty` | In the table | "Clear" `ghost` | `status` |
| All done (Inbox, To do) | `first-use` with the check icon: new prop `icon?: 'plus' \| 'check'` | In the content | none | none |
| The screen can't load | `error` | In place of the content; the frame and menu stay | "Try again" `primary`, `reference` | `alert` |
| A part can't load | `Banner err` in that part's place | | "Try again" | `alert` |
| Not allowed | `no-access` | In place of the content | who can, in words | none |
| Not found | `no-results`, `headingLevel={1}` | `ScreenState` | back to the list | none |

"Try again" is one part in the dashboard: `TryAgain`, new `app/src/components/try-again.tsx`, `'use client'`, props `href` (this screen's own address, given by the server). It draws `ButtonLink look="primary" prefetch={false}`, so before scripts it is a plain link that loads the screen again; with scripts a plain press calls `event.preventDefault()` and `router.refresh()` inside `useTransition` (`aria-busy` while it runs), and a press with Ctrl, Cmd or the middle button stays a link. On the buyer site and creator pages: a link to the same address. An empty list and a failed one must never look alike.

### 4.6 Frames

**Buyer site** (phase 2): `BuyerFrame`, `app/src/components/buyer-site/frame.tsx`, drawn by `app/buyer/src/render.tsx`. `<BuyerFrame current="purchases"|"sellers"|"requests"|"earnings"|"account"|null email? counts={{ requests }} earns banner? />`. `current={null}` is the signed-out shape.

```
from 1024                                                phone
┌────────────────────────────────────────────────────┐   ┌──────────────────────┐
│ ▣ levuche                    ana@example.com  (A)  │   │ ▣ levuche       (A)  │ 48
├────────────┬───────────────────────────────────────┤   ├──────────────────────┤
│ Purchases  │ Your purchases                        │   │ Your purchases       │
│ Sellers    │ Signed in as ana@example.com          │   │ Signed in as …       │
│ Requests ② │                                       │   │                      │
│ Earnings   │ ┌───────────────────────────────────┐ │   │ ┌──────────────────┐ │
│ Account    │ │ PurchaseRow · Sam Lee             │ │   │ │ PurchaseRow      │ │
│            │ │ PurchaseRow · Mia Studio          │ │   │ │ PurchaseRow      │ │
│    232     │ │ PurchaseRow · Sam Lee             │ │   │ └──────────────────┘ │
│            │ └───────────────────────────────────┘ │   │ Privacy · Terms · …  │
│            │ Newer purchases    Older purchases    │   ├──────────────────────┤
│            │ Privacy · Terms · Buying … · ©        │   │ ⌂    ◫   ↩②   ☰   ○ │ 60
└────────────┴───────────────────────────────────────┘   └──────────────────────┘
```

| Part | Spec |
|---|---|
| Skip link | First in the page: "Skip to the page", shows on focus, goes to `<main id="main" tabindex="-1">` |
| Header | `<header>`, 52 (48 on a phone), `bg-lv-surface border-b border-lv-line`, content `max-w-app-content px-4 md:px-6`. Left: logo linked to `/purchases` (signed out `/`), `logoClasses()` with `LevucheLogoMark compact`. Right: one link to `/account`, 44 px tall, holding the email (from 768, masked from recordings, cut with an ellipsis at 24ch) and `Avatar` 28 with initials; its name is "Your account, {email}". No menu that opens: Sign out and "Open your dashboard" stand on SB-35 |
| Menu | `<nav aria-label="Main">`. Items, in this order: Purchases, Sellers, Requests (phase 3), Earnings (only when they ever joined a program), Account. `CountBadge` on Requests, with the hidden words "waiting for you". From 1024 `SubMenu` 232 px with one group and no group title (make `title` optional); 768 to 1023 a row of links under the header, 44 px, the open one with a 2 px `border-lv-primary` under it; on a phone the bottom bar, `fixed`, `z-(--lv-z-sheet)`, `bg-lv-surface border-t`, icon 20 over a 12 px word, `aria-current="page"` in `text-lv-text` with a 2 px `bg-lv-primary` line on top, others `text-lv-text-3` |
| Icons | Purchases `BagIcon`, Sellers `StoreIcon`, Requests `ReplyIcon`, Earnings `WalletIcon`, Account `UserIcon` |
| Content | Lists `max-w-app-content`; forms, one request and Account `max-w-app-form`. Phone: `pb-[calc(60px+env(safe-area-inset-bottom)+1.5rem)]` |
| Signed out (SB-30, SB-38, SB-39) | Header with the logo only, no menu, content centred in `max-w-app-form` |
| Banner place | Above the title, one, `mostUrgent()`: the account goes on a date, a payment came back, confirm your PayPal email, the result of the last press. The offline line of `/buyer.js` takes the same place, `role="status"`, drawn `hidden` |
| Avatar of a seller | `Avatar square` (new prop, phase 2), 40 px, with `src` or initials. A person's stays round |
| Footer | `text-app-small text-lv-text-3`, links `min-h-11` on touch, the ownership line |

**Inbox** (SS-16, phase 3), inside `SellingFrame`

```
under 672 px of content                    from 672 (a 1280 window): list 280 px, the open one beside it
┌──────────────────────────────────────┐   ┌───────────────────────┬──────────────────────────────┐
│ Inbox                                │   │ ( Waiting for you 3 ) │ Ana asks for a refund        │
│ What buyers ask you, with what’s     │   │ [ Search            ] │ RequestCard, order, thread   │
│ due first.                           │   │ ▌• Ana Ruiz           │ [ Say yes and refund ]       │
│ ( Waiting for you 3 ) ( Waiting for  │   │   Refund · Presets 2  │ [ Ask something ]            │
│ the buyer 1 ) ( Bank disputes 1 ) …  │   │   [2 days left]       │ [ Turn down ]                │
│ [ Search buyers, products, numbers ] │   │ • Ben Cole            │                              │
│ ┌──────────────────────────────────┐ │   │   Problem · Portraits │                              │
│ │ • Ana Ruiz          [2 days left]│ │   │   [Late by 1 day]     │                              │
│ │   Refund · Presets 2             │ │   │ Guest                 │                              │
│ │   “The file won’t open on…”      │ │   │   Message · Presets 2 │                              │
│ └──────────────────────────────────┘ │   │   [New]               │                              │
└──────────────────────────────────────┘   └───────────────────────┴──────────────────────────────┘
```

A list, not a table: `ListRow` in a `<ul>`, one `Card`, sorted by due day, disputes first on the same day (Messages and Done newest first). Each row: `Avatar`, buyer, kind and product, the first 80 letters of what they wrote, `StatusChip` from `statusLook`. New rows: a dot and `font-semibold` on the buyer (`ListRow unread unreadWord="New"`). What they wrote is `quote`, the chip `chip` (4.4). The open row has `selected` (`bg-lv-surface-3` and a 2 px `bg-lv-primary` bar at the start). From `@2xl` of the content (4.7) the right side is the page `/inbox/<id>` in a nested layout, `<section aria-label>`, so links and Back work; with less room list and one are two screens. The nested layout can't know the width, so it draws both and hides one with `@max-2xl:hidden`: the list on `/inbox/<id>`, the empty pane on `/inbox`. A hidden list costs one read; it is the one just left. A dispute's row opens SS-20. The count in the menu is `CountBadge` with words "waiting for you".

**Close this site** (SS-21, phase 1), `max-w-app-form`, own page, never a dialog

```
‹ Settings
Close Sam’s Studio                                                  (text-app-display)

┌ Only want to stop selling? ───────────────────────────────┐  Banner info
│ Take your products off your pages and publish. Your pages │
│ and links stay.                         [ Open the editor ]│
└────────────────────────────────────────────────────────────┘
┌ What happens ─────────────────────────────────────────────┐  plain list, icons by
│ ! All your pages come down now, also those that sell       │  meaning, not steps.
│   nothing                                                  │  The first in bold
│ ! It takes no new orders from now                          │
│ ✓ Your buyers keep their orders and files                  │
│ ✓ Fans are still paid what they earned                     │
│ ✓ You can undo this until 24 January 2027                  │
│ ! After it is closed for good (once nothing is open, and   │
│   not before 21 June 2027) this site never sells again     │
│ ! What you paid for the site isn’t given back              │
└────────────────────────────────────────────────────────────┘
┌ Still open ────────────────────────────────────────────────┐  OpenItemsList,
│ ▢ 2 orders to send                   [First]     [ Send ]  │  as="actions"
│ ▢ 1 call to come   Thu 7 Jan 2027               [ See it ] │
└────────────────────────────────────────────────────────────┘
  Calls to come:  (•) They still go ahead  ( ) Cancel them and refund    Radio, only when any
┌ Tell your buyers ──────────────────────────────────────────┐
│ We email 41 buyers tomorrow that you’re closing.           │
│ See the email                                              │
└────────────────────────────────────────────────────────────┘
Type samstudio to confirm
[                                        ]                       TextField, error on submit
[ Close this site ]  [ Not now ]                                 danger-fill lg, ghost lg
```

The one place outside a dialog where `danger-fill` is right: the page itself is the confirmation. The button is on from the start; pressed with the wrong name it shows the field's error and moves focus there. "Not now" is a link back. If the open things can't be read, the list is a `Banner err` and the button is `aria-disabled` with the reason in its description. `AlertIcon` in `text-lv-danger` marks what is lost, `CheckIcon` in `text-lv-success` what stays; hidden words "You lose: " and "Stays: " say the same (M63). The rows, their order and the lines about Stripe and the site's price are SS-21's; the words 50-messages' SS-21. Never "closes today" or "right away" (M32).

### 4.7 Room beside the menus: columns by container (phase 1)

From 1024 the app's menu (232, `app/src/components/app-shell/shell-frame.tsx`) and Selling's (232, `SEL/layout.tsx`) stand beside the content, and `SellingFrame` has 48 px of padding. So the window's width says nothing about the room left:

| Window | Menus | Room for the content | Largest step passed | Drawn as |
|---|---|---|---|---|
| 320, 390 | none | 288, 358 | none | one column, tables as cards |
| 640 | none | 608 | `@xl` | one column, tables |
| 768 | rail 56, Selling's bar | 664 | `@xl` | one column, tables |
| 1023 | rail 56, Selling's bar | 919 | `@4xl` | two columns, 595 and 300 |
| **1024** | 232 and 232 | **512** | `@lg` | **one column**, tables as cards |
| 1024, app's menu folded | 56 and 232 | 688 (673 with a scroll bar) | `@2xl` | two columns, 364 (349) and 300 |
| 1280 | 232 and 232 | 768 (753) | `@2xl` | two columns, 444 (429) and 300 |
| 1440 | 232 and 232 | 928 | `@4xl` | two columns, 604 and 300 |

(`@sm` 384, `@lg` 512, `@xl` 576, `@2xl` 672, `@4xl` 896 px: Tailwind 4's own container steps; `md:p-6` gives 24 on each side, a phone 16.)

```tsx
// SEL/screen.tsx, SellingFrame: the last div
<div className={cn('@container flex min-w-0 flex-col gap-5', !wide && 'max-w-180')}>{children}</div>
```

| Screen | Columns | Under the step |
|---|---|---|
| SS-03 Overview | `grid grid-cols-1 gap-6 @2xl:grid-cols-[minmax(0,1fr)_300px]`: To do and latest orders · figures | one column: To do, latest orders, figures. Latest orders are `ListRow`s with `chip` and `time`, never a table |
| SS-09 One order | the same grid, `items-start` | one column, order of parts as in 11 |
| SS-16, SS-17 Inbox | `@2xl:grid-cols-[280px_minmax(0,1fr)]` | two screens |
| SS-20 One dispute | as SS-09, the right column `@2xl:sticky @2xl:top-4` | one column, "How to answer" before the facts |
| SS-19 One buyer | as SS-09 | one column |

Rules:

- Inside Selling, `lg:`, `xl:` and `2xl:` may not set columns, widths or order. `sm:` and `md:` may, below 1024 nothing stands beside the content but the rail. Lint rule 17.
- A part that can stand in a narrow column asks its own room: `Card` content gets `@container` where the part has buttons or a table (`RequestCard`, `LevucheAsks`, the parcel form). The nearest container answers.
- **Tables.** `[data-table-stack]` stacks by the window today (`app/src/app/globals.css:400-450`, under 640 px), so a table at 1024 has 512 px and scrolls sideways. In `app-ui.css` (4.2) the region becomes the container: `[data-table-stack] { container-type: inline-size; }`, and the block of rules stands in `@container (width < 36rem)` in place of the media rule. Phase 1, with the Selling screens; look at every `stack` table once at 640, 768 and 1024.
- Nothing `position: fixed` may stand inside a container: older browsers fix it to that box. Dialogs and popovers are in the top layer, so they are fine; `TableBulkBar` is `sticky`, fine too.
- SS-01, SS-21 to SS-26 have one menu beside them. SS-01 uses the same grid on its own `@container`; the others are one column of 560.
- Test, `layout.spec.ts`, at 1024 and 1280 with both menus open, and at 1024 with the app's menu folded: the main column is at least 280 px wide, no part is wider than its column, no sideways scroll but inside a table's region.

### 4.8 Which screen draws which part

11 and 10 name data and presses; these are the parts they use. A screen's own files hold only what to pass in. A builder who wants something that isn't here adds it to 4.3 first.

| Screen | Parts |
|---|---|
| SS-01, SS-03 To do | `OpenItemsList as="links"`, rows `ListRow wrap tone` |
| SS-02, new owner's steps on SS-26 | `StepList`, `FormErrors` |
| SS-03, SS-08, SS-18 | `StatusChip` from `mainStatus`, `OrderNumber`, `CursorPager` (SS-08, SS-18), `PersonLine` (SS-18) |
| SS-09 | `Banner`, `RequestCard` (3), `LevucheAsks` (3), `MoneyLines`, `PersonLine lg`, `DeadlineLine`, `Timeline`, `MessageThread` (3), `OrderNumber` |
| SS-10 | `StatusChip` from `statusLook('service', …)` in `statuses.ts` (`status-tones.ts` ends), `DeadlineLine` |
| SS-16, SS-17 | `ListRow` with `chip`, `quote`, `selected`; `RequestCard`, `LevucheAsks`, `MessageThread`, `FileDrop`, `Timeline`, `CursorPager` |
| SS-20 | `DeadlineLine kind="bank"`, `MoneyLines`, `StatusChip` |
| SS-21, SS-22, SS-25 | `OpenItemsList as="actions"`, `Banner` |
| SS-29 | `PersonLine`, `MoneyLines`, `Timeline`, `RequestCard` (3) |
| SB-05 | `SiteNotice`, `OrderSummary`, `OrderDeadline`, `OrderPaid`, `OrderHelp`, `Badge`; in 3 `RequestPanel`, `OrderThread`, `OrderTimeline` |
| SB-01 to SB-03, SB-05a, SB-08 | `FormErrors`; SB-05a `RequestChoices`, `RequestForm`, `OrderFilePicker` |
| SB-11, SB-12 | `PageNotice`, `LevucheFooter` |
| SB-31, SB-32, SB-37 | `PurchaseRow` in one `Card`; `Avatar square`, `ButtonLink wrap`; `ListRow` with `chip` |
| SB-33, SB-34 | `EarningsTotals`, `PlainAddress`, `Banner`, `StatusChip` from `statusLook('fan', …)` |
| SB-36 | `OpenItemsList as="actions"`, `FormErrors` |

### 4.9 Dates, money, names: the code (phase 0)

Run for this document with the examples below. One function each; no screen formats by itself (lint rule 9).

**`ui/src/system/dates.ts`** (new; both functions exported from ui's index, and by themselves as `@levuche/ui/dates` in `package.json`'s `exports`, as `./safe-color` is, so the buyer Worker and node tests load no block)

```ts
import { isTimeZone } from './calendar';

const DAY_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
  'August', 'September', 'October', 'November', 'December'];

/** A date for a buyer: "8 December 2026" in a sentence, "8 Dec 2026" in a row. '' when it isn't a date. */
export function buyerDate(
  when: string | Date | null | undefined,
  { style = 'sentence', zone, locale }: { style?: 'sentence' | 'short'; zone?: string; locale?: string } = {}
): string {
  if (!when) return '';
  const date = new Date(when);
  if (Number.isNaN(date.getTime())) return '';
  // A day without a time is that day everywhere: no zone may move it.
  const timeZone = typeof when === 'string' && DAY_ONLY.test(when) ? 'UTC' : isTimeZone(zone) ? zone : 'UTC';
  if (locale && !/^en(-|$)/i.test(locale)) {
    try {
      return new Intl.DateTimeFormat(locale, {
        day: 'numeric', month: style === 'short' ? 'short' : 'long', year: 'numeric', timeZone,
      }).format(date);
    } catch { /* an unknown language: English below */ }
  }
  // English is built from parts: "Sept" or "Sep" depends on the browser's data.
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'numeric', year: 'numeric', timeZone })
      .formatToParts(date).map(({ type, value }) => [type, value]));
  const month = MONTHS[Number(parts.month) - 1];
  return `${Number(parts.day)} ${style === 'short' ? month.slice(0, 3) : month} ${parts.year}`;
}
```

- `policyDate(updated, locale)` (`ui/src/organisms/policy.tsx:27`) stays exported and becomes `buyerDate(updated, { locale })`. Today it gives "December 8, 2026" for `en`, has no short form, and always reads in UTC. Its callers: `policy.tsx:85`, `checkout.tsx:2119` and `course-area.tsx:170` get a day without a time or an "updated" moment and stay on it; `buyer-area.tsx:89` and the app's `page-account-view.tsx:116` move to `buyerDate` with `zone` and `style: 'short'`, and stop cutting the time off (`paidAt.slice(0, 10)` is the UTC day).
- `zone`: the booking's `tz`, else the visitor's `cf.timezone`, else UTC (10 §1.5). `locale`: the page's language. The buyer site passes no `locale`.
- An order paid at 22:30 on 8 December in New York (`2026-12-09T03:30:00Z`): `{ zone: 'America/New_York' }` "8 December 2026", with `style: 'short'` "8 Dec 2026", with `locale: 'hi'` "8 दिसंबर 2026"; no zone "9 December 2026". `'2026-12-08'` is "8 December 2026" in every zone. An unknown zone reads as UTC, an unknown language as English. These are the tests (`dates.test.ts`), and `ui/e2e/rich-text.spec.ts:306-309` changes its English line only.

**The same file**, `whenWords` for a moment with its time ("Thursday 7 January 2027, 3:00 pm, New York time"; UTC: "…, 12:00 am, UTC")

```ts
export function whenWords(iso: string, zone?: string): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return '';
  const here = isTimeZone(zone) ? zone : 'UTC';
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone: here, weekday: 'long', hour: 'numeric', minute: '2-digit', hourCycle: 'h12' })
      .formatToParts(at).map(({ type, value }) => [type, value]));
  const place = here.split('/').pop()!.replace(/_/g, ' ');
  return `${parts.weekday} ${buyerDate(iso, { zone: here })}, ${parts.hour}:${parts.minute} ${parts.dayPeriod.toLowerCase()}, ${place === 'UTC' ? 'UTC' : `${place} time`}`;
}
```

**`app/src/lib/billing.ts`**, beside `formatPrice`

```ts
/** Money that moved or is owed: always the currency's digits. Amounts in its smallest unit. */
export function formatMoney(
  amount: number, currency: string,
  { code = false, minus = false }: { /** Two currencies on this page. */ code?: boolean; /** Taken off: "−$20.00". */ minus?: boolean } = {}
): string {
  const cur = currency.trim().toUpperCase();
  const digits = minorDigits(cur);
  const value = Math.abs(amount) / 10 ** digits;
  const sign = (minus ? amount !== 0 : amount < 0) ? '\u2212' : '';
  let shown: string;
  try {
    shown = new Intl.NumberFormat('en', {
      style: 'currency', currency: cur, currencyDisplay: code ? 'narrowSymbol' : 'symbol',
      minimumFractionDigits: digits, maximumFractionDigits: digits,
    }).format(value).replace(/\u00a0/g, ' ');
  } catch {
    return `${sign}${value.toFixed(digits)} ${cur}`;
  }
  return `${sign}${shown}${code && !shown.includes(cur) ? ` ${cur}` : ''}`;
}
```

| Call | Reads |
|---|---|
| `(2000, 'usd')`, `(1000, 'jpy')` | $20.00, ¥1,000 |
| `(2000, 'cad')`; with `code` | CA$20.00; $20.00 CAD |
| `(900, 'usd', { code: true })` | $9.00 USD |
| `(20000, 'kwd', { code: true })`: no sign of its own, so its code isn't said twice | KWD 20.000 |
| `(-2000, 'usd')`, `(2000, 'usd', { minus: true })` | −$20.00 |
| `(0, 'usd', { minus: true })` | $0.00 |

- `code` is one decision for a whole page: `new Set(amounts.map(({ currency }) => currency)).size > 1`, made where the page is put together, never by a row.
- For a screen reader "−$20.00" stands beside a word that says it ("Refunded", "Discount").
- `formatPrice` stays on price tags: `/buy`, a sale card, SS-04, SS-05, the price of a site. Everything else that draws an order's, share's or payout's amount moves to `formatMoney`: `order-view.tsx`, `page-account-view.tsx`, `fan-earnings.tsx` and the files under `SEL/`.

**`app/src/lib/short-name.ts`**

```ts
/** A name for a chip: whole up to `max` letters, else cut with "…". Counts what a person sees as one letter. */
export function shortName(name: string, max = 24): string {
  const whole = name.trim();
  const letters = Array.from(new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(whole), ({ segment }) => segment);
  return letters.length <= max ? whole : `${letters.slice(0, max - 1).join('').trimEnd()}…`;
}
```

24 letters and "Waiting for " are about 240 px at 12 px, which fits a card at 320. Used by the words of `STATUS_WORDS` that hold `{seller}`, `{buyer}`, `{name}` or `{email}`, in one place: `statusWords` in `statuses.ts` runs each such value through it before it fills the sentence.

## 5. `LEVUCHE_PAGE_THEME`

New file `app/src/lib/levuche-page-theme.ts` (phase 0). Levuche's own look for `@levuche/ui` parts, for every page that has no creator look to take.

```ts
import type { PageDesign } from './design.ts';

/** Values are design/tokens/levuche-tokens.css, light and dark. A test keeps them in step. */
export const LEVUCHE_PAGE_THEME = {
  scheme: 'auto', radius: 12, buttonRadius: 8, font: 'g:inter', headingFont: 'g:sora',
  colors: {
    bg: '#f6f7fd', surface: '#ffffff', surface2: '#eef0fb', border: '#e3e5f3',
    text: '#14154a', text2: '#3a3b5c', link: '#24257a',
    accent: '#24257a', onAccent: '#ffffff', band: '#24257a', onBand: '#ffffff',
  },
  darkColors: {
    bg: '#0d0e26', surface: '#14153a', surface2: '#1c1e4a', border: '#2c2e63',
    text: '#f1f2fc', text2: '#c9cbf2', link: '#ffcb66',
    accent: '#ffb627', onAccent: '#14154a', band: '#24257a', onBand: '#ffffff',
  },
} satisfies PageDesign;
```

| Pair | Light on bg, surface, surface-2 | Dark on same |
|---|---|---|
| text | 15.9, 17.0, 15.0 | 17.0, 15.7, 14.1 |
| text-2 | 10.0, 10.7, 9.4 | 12.0, 11.1, 10.0 |
| link | 12.1, 13.0, 11.4 | 12.6, 11.7, 10.5 |
| danger | 6.1, 6.5, 5.7 | 10.0, 9.2, 8.3 |
| button words on button; button on page | 13.0; 12.1 | 9.7; 10.8 |
| field edge (60% text) on bg, surface | 4.5, 4.8 | 6.6, 6.1 |

**Used at**, each with the design and not only the theme, so `<html>` gets the right colour and `color-scheme` too:

| File | Today | Change |
|---|---|---|
| `app/sites/src/render.tsx`, account (:985, :999) and order (:1045, :1073) | `snapshot ? readDesign(…) : {}` and `theme={snapshot ? designTheme(design) : undefined}` | `const design = snapshot ? readDesign(snapshot.theme) : LEVUCHE_PAGE_THEME;` and `theme={designTheme(design)}` |
| same file, buy, program and policy pages | need a snapshot | same line, so a missing one can never fall to orange |
| `Missing` → `PageNotice` | `--lv-*`, light only | `design: LEVUCHE_PAGE_THEME` |
| `app/src/app/affiliates/join/[programId]/page.tsx:218` (`Plain`) | no theme | `theme={designTheme(LEVUCHE_PAGE_THEME)}` |

The neutral order page looks for the seller's site first (by the order's `workspaceId`) and takes its last look; only when that fails does it use this theme.

Tests (`levuche-page-theme.test.ts`): each value equals the token of its name in `design`'s file copy in kit; `contrastIssues(LEVUCHE_PAGE_THEME)` is empty; `pageRootStyle` answers `color-scheme:light dark;background-color:light-dark(#f6f7fd, #0d0e26)`; the order page drawn with no snapshot holds none of `#c2410c`, `#ff8a3d`, `#fff4ec`.

## 6. Parts we don't draw

### 6.1 BuildBase variables (phase 0)

The `.saas-os-ui` block at `app/src/app/globals.css:60-124` still holds old values. These lines change; the others are right.

| Variable | Light | Dark |
|---|---|---|
| `--background` | `0 0% 100%` | `238.4 48.7% 15.3%` |
| `--card`, `--popover` | `0 0% 100%` | `238.4 48.7% 15.3%` |
| `--muted` | `231.4 63.6% 97.8%` (no change) | `237.6 49% 10%` |
| `--border` | `232.5 40% 92.2%` | `237.8 38.5% 28%` |
| `--input` | `237 17.9% 56.1%` | `238.1 27.7% 56.1%` |
| `--info` | `239.3 54.4% 31%` | `237.1 61.2% 86.9%` (no change) |
| `--radius` | `0.75rem` | same |
| `font-family` | `var(--font-inter), system-ui, sans-serif` | same |

- `--muted` is the canvas, not `surface-2`: the settings window paints itself with it (`sdk/src/providers/workspace/ui/SettingsDialog.tsx:267`) and lays white cards on top. In dark that must be dark cards on a darker ground, like every other screen.
- The block moves to `@levuche/kit/buildbase.css` (new), imported by app and website, so there's one copy (F16). A kit test checks each triplet against its `--lv-*` hex, within 1 of each channel.
- `app/e2e/sdk-theme.spec.ts:21`: the dark `surface` becomes `rgb(13, 14, 38)`; add one check that a card in the dialog is `rgb(20, 21, 58)`.
- Buttons can't match fully (36 px tall, their own corner). Don't fight it with selectors. SS-11 (Bookings) and the sales figures on SS-03 are drawn with `app-ui` on the SDK's data hooks, as Orders and Products already are.
- `SellerStatusBadge` is not shown any more; `StatusChip` with `statusLook('seller', …)` takes its place (F32).

### 6.2 Stripe seller screens (phase 1)

Today the SDK reads seven values from BuildBase's variables, once, when the part is mounted (`sdk/src/components/selling/mount-connect-component.ts:90-128`). Asked of BuildBase (optional, M26): a provider setting `selling.connectAppearance: { light, dark, fonts }`, and on a change of `data-lv` on `<html>` a call of `instance.update({ appearance })`, which Stripe supports ([dark mode](https://docs.stripe.com/connect/embedded-appearance-support-dark-mode)). Names checked against [Stripe's list](https://docs.stripe.com/connect/embedded-appearance-options).

New file `app/src/lib/connect-appearance.ts`:

| Variable | Light | Dark |
|---|---|---|
| `colorPrimary` | #24257A | #FFB627 |
| `colorBackground` | #FFFFFF | #14153A |
| `colorText` | #14154A | #F1F2FC |
| `colorSecondaryText` | #5B5D7E | #A3A6D6 |
| `colorBorder` | #E3E5F3 | #2C2E63 |
| `colorDanger` | #B42318 | #FF9B9B |
| `offsetBackgroundColor` | #EEF0FB | #1C1E4A |
| `buttonPrimaryColorBackground`, `…Border` | #24257A | #FFB627 |
| `buttonPrimaryColorText` | #FFFFFF | #14154A |
| `buttonSecondaryColorBackground` | #FFFFFF | #14153A |
| `buttonSecondaryColorBorder` | #7B7DA3 | #7072AE |
| `buttonSecondaryColorText` | #14154A | #F1F2FC |
| `buttonDangerColorBackground`, `…Border` | #B42318 | #FF9B9B |
| `buttonDangerColorText` | #FFFFFF | #14154A |
| `actionPrimaryColorText` | #24257A | #FFCB66 |
| `actionSecondaryColorText` | #3A3B5C | #C9CBF2 |
| `formBackgroundColor` | #FFFFFF | #14153A |
| `formHighlightColorBorder`, `formAccentColor` | #24257A | #FFB627 |
| `formPlaceholderTextColor` | #5B5D7E | #A3A6D6 |
| `badgeNeutralColorBackground`, `…Text`, `…Border` | #EEF0FB, #3A3B5C, #EEF0FB | #1C1E4A, #C9CBF2, #1C1E4A |
| `badgeSuccessColorBackground`, `…Text`, `…Border` | #E3F5EA, #14532D, #E3F5EA | #0F3320, #A7EBC2, #0F3320 |
| `badgeWarningColorBackground`, `…Text`, `…Border` | #FFF4DC, #6B4A00, #FFF4DC | #3A2C08, #FFD27A, #3A2C08 |
| `badgeDangerColorBackground`, `…Text`, `…Border` | #FDECEC, #8A1C14, #FDECEC | #3A1717, #FFC2C2, #3A1717 |
| `overlayBackdropColor` | rgba(13,14,38,0.48) | rgba(0,0,0,0.6) |
| `borderRadius`, `overlayBorderRadius` | 12px, 16px | same |
| `buttonBorderRadius`, `formBorderRadius`, `badgeBorderRadius` | 8px, 8px, 11px | same |
| `fontFamily`, `fontSizeBase`, `spacingUnit` | `Inter, system-ui, sans-serif`, 14px, 8px | same |
| `headingXlFontSize`, `headingLg…`, `headingMd…`, `headingSm…` | 18px, 18px, 15px, 14px, weight 600 | same |
| `overlayZIndex` | 55 | same |
| `overlays` (beside `variables`) | `dialog` | same |

- `colorBorder` also draws field edges at 1.25:1 in light: Stripe has no edge colour for a field at rest. Accepted, because we can't change it; `formHighlightColorBorder` holds on focus.
- Inter must be given to Stripe's frame through `fonts` with the font file's address, or it falls back to the system font. Accepted if BuildBase doesn't pass it.
- Until BuildBase ships it: the seven values follow from 6.1, and each Stripe part is wrapped in `<div key={resolvedTheme}>` so it mounts again on a change of theme. **Not** while a form is open (SS-02, SS-20, and SS-14's Bank account, where a phone going dark at sunset would lose a typed account number): there the change waits for the next visit, or typed answers would be lost.
- Look at each part once in dark on dev before release: the main button's words must be navy.

### 6.3 Stripe Checkout

Buyers pay on Stripe's page in the **seller's own** Stripe branding: for direct charges Stripe uses the connected account's settings ([docs](https://docs.stripe.com/payments/checkout/customization/appearance)). BuildBase sends no `branding_settings`, and we don't ask it to: the name there must be the one on the buyer's bank statement. SS-14 gets one line with a link, "Your logo and colours on the payment page are set in Stripe".

## 7. Hosted sign-in for the buyer site (phase 2)

BuildBase draws this page (SB-30, second step). One client can have its own name, logo, dark logo, favicon, colour and words (`os/docs/content/sign-in-setup/sign-in-page.mdx`, "One app with its own look"). Layout, panel picture, corners, font, theme mode, CSS and badge belong to the whole organization, so changing them changes the dashboard's sign-in too. **We change only the client's own fields.**

| Field, in "One app's own look", app = the buyer client | Value |
|---|---|
| Display name | Levuche |
| Logo | `design/brand/logo/png/levuche-logo-640w.png` (SVG `levuche-logo.svg` if the field takes it) |
| Logo for dark mode | `design/brand/logo/png/levuche-logo-on-dark-640w.png` |
| Favicon | `design/brand/favicon/icon-192.png` |
| Brand colour | `#24257A` |
| Words | 50-messages.md, "Buyer site: sign in" |

Organization settings to **check**, with the owner's press in the console:

| Setting | Rule |
|---|---|
| Light or dark | The page keeps the brand colour in dark, so a navy button would sit on a dark card at 1.35:1. If the page follows the device and custom CSS isn't on the plan: set **Always light**. If custom CSS is on the plan: follow the device and add the block below |
| Badge "Secured by BuildBase" | Hidden if the plan has white-label. Buyers never read "BuildBase" from us |
| Help, Terms, Privacy links | levuche.com/contact, /terms, /privacy. All empty today |

```css
/* Only with a white-label plan. Target variables, never layout. */
.dark{--background:237.6 49% 10%;--card:238.4 48.7% 15.3%;--card-foreground:234.5 64.7% 96.7%;
--foreground:234.5 64.7% 96.7%;--muted-foreground:236.5 38.3% 73.9%;--primary:39.7 100% 57.6%;
--primary-foreground:238.9 57.4% 18.4%;--ring:39.7 100% 57.6%;--border:237.8 38.5% 28%;--input:238.1 27.7% 56.1%}
```

The variable names on that page are INFERRED from the SDK's. The console's preview shows neither the font nor the CSS: check the live page, light and dark, 320 and 1280, before switching the buyer site on.

SB-30's own front page is ours: signed-out frame (4.6), title, lead, one `ButtonLink primary lg` "Sign in" to `/sign-in`, then the small print and the small links. **No email box**: the hosted page asks for the address and the code. No picture, no marketing.

## 8. Emails (phase 1)

### 8.1 One shell

Source: `design/brand/email/html/build.py`. Every BuildBase template is built from it. Emails Levuche writes in code (the sign-in link and a seller's news) use the same values through one new module, `app/src/lib/email-shell.ts` (F7). No third shell.

| Part | Value |
|---|---|
| Ground | #F6F7FD, padding 32 12 (16 8 under 620 px) |
| Width | 600 px, table layout, inline styles, no web fonts, no tracking picture |
| Header | #24257A, padding 26 40, corners 20 20 0 0, on-dark logo 140 x 37, linked to levuche.com |
| Hero | 1200 x 400 picture shown at 600, `alt=""` |
| Rule | 6 px #FFB627 |
| Card | #FFFFFF, side padding 40 (24 on a phone) |
| **Sold-by line**, buyer emails about an order, new | First in the card, padding 24 40 0: "Sold by {seller}", 14/20, 600, #3A3B5C. On the receipt a second line, 13/20 400 #5B5D7E: the legal or business name and address the order keeps (M76), only when they are set |
| Title | Sora 28/36 700 -0.02em #14154A; 24/31 on a phone |
| Text | 16/26 #3A3B5C; bold and names #14154A |
| Details panel | #F6F7FD, 1 px #E3E5F3, radius 14; label 13/20 600 #5B5D7E, value 15/20 #14154A |
| Quote (a buyer's or seller's words) | #F6F7FD, left rule 4 px #FFB627, 16/25 #14154A. The words come from `mailExcerpt(text)` (30 C11): the first 200 letters, web addresses as "[link]", so nothing a stranger typed can be pressed in Levuche's mail |
| Button, one | #24257A, #FFFFFF, 16/20 600, padding 15 28, radius 12 |
| Later links | 15/22 600 #24257A, "Text →" |
| Code | #FFF4DC, 1 px #FFB627, radius 16; digits monospace 34/42 700, 8 px apart, #14154A |
| Note | 13/20 #5B5D7E |
| Footer | 13/20 and 12/18 #5B5D7E on #F6F7FD, links underlined |

`build.py` still has the old line colour #DDE0F3 as `border`; it becomes #E3E5F3 (`line`).

| Pair | Ratio |
|---|---|
| Text #3A3B5C on white | 10.7 |
| Small print #5B5D7E on white, on #F6F7FD | 6.3, 5.9 |
| Button | 13.0 |
| Code hint #6B4A00 on #FFF4DC | 7.4 |

### 8.2 Which hero

| Emails | Hero |
|---|---|
| Orders, parcels, refunds, returns, service orders, closing | `orders` |
| Requests, messages | `messages` |
| Bookings | `bookings` |
| Bank disputes, failed payouts, tax, documents | `billing` |
| Fans: share, payment, PayPal address | `earnings` |
| Sign-in, new device, account deletion | `security` |
| Team | `team` |
| Late or urgent seller emails (dispute due, payout came back) | **no hero**: the words must be on the first screen. `build.py` gains `hero: none` |

All eight exist. Nothing to draw.

### 8.3 Dark mail apps

Decision: **light only**, `color-scheme` and `supported-color-schemes` stay `light`. Gmail on a phone and Outlook may turn colours over by themselves whatever we ask, so the shell must survive it, not fight it:

| Rule | Why |
|---|---|
| The logo sits on a navy cell set with both `bgcolor` and `background` | The on-dark logo stays readable if the cell isn't touched, or is lightened a little |
| No picture with dark words on a see-through ground | It would vanish |
| No words inside pictures | |
| The button is a table cell with a colour, not a picture | It keeps its words |
| Every coloured cell sets its words' colour itself | A half-turned email never ends with dark on dark |
| `alt="Levuche"` on the logo in #FFFFFF, 20/24 600 | Reads when pictures are off |

Test for each new template: a test send seen in Gmail (web, iPhone, Android, light and dark), Apple Mail (light and dark), Outlook on Windows. Pictures off once. 320 px once. Plain-text part has the same facts and links.

### 8.4 `app/src/lib/email-shell.ts`

```ts
type Block = { kind: 'p' | 'note' | 'quote'; text: string } | { kind: 'button' | 'link'; label: string; href: string }
           | { kind: 'details'; rows: [string, string][] };
export function emailShell(given: { title: string; preheader: string; soldBy?: string; blocks: Block[]; footer: string[]; look: 'levuche' | 'seller' }):
  { html: string; text: string };
```

- `levuche`: header, rule and card as above, no hero. For the page's sign-in link: title, one button "Sign in", a note with how long the link works.
- `seller`, for news (B-70): **no Levuche header and no amber rule**, since the seller wrote it. White card, the seller's name 16/24 600 #14154A on top, their words 16/26 #14154A, a hairline #E3E5F3, then the footer 13/20 #5B5D7E with the stop link first.
- Every value is escaped, `{{` and `}}` come apart (`noTags`, as today), links only https.
- It builds the plain text from the same blocks. Replaces the inline styles at `app/src/lib/selling/buyer-access-email.ts:37, 46` and `app/src/lib/selling/buyer-emails.ts:195, 219, 246`.
- The logo is a public file: `app/public/email/levuche-logo-on-dark.png`, 280 x 74, made from `levuche-logo-on-dark.svg`.
- Tests: no colour outside the table above (a pattern over the output); one `button` at most; text holds every link.

## 9. Icons and pictures

### 9.1 Icons to add to `app/src/components/app-icons.tsx` (phase 0)

Same drawing as the rest: 24 box, 2 px stroke, round ends, `currentColor`, `aria-hidden`, 18 px by default, 16 in menus and rows, 14 in a timeline dot, 20 in the bottom bar. Drawn and looked at for this document at 7 times their size, all but `BellIcon`, which was added later and not looked at; look at each at 16 px before merging.

| Name | Inside `<Svg>` | For |
|---|---|---|
| `InboxIcon` | `<path d="M4 13l2.5-8h11L20 13v6H4z"/><path d="M4 13h4.5a3.5 3.5 0 0 0 7 0H20"/>` | Inbox |
| `ReceiptIcon` | `<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>` | Invoice, documents |
| `RefundIcon` | `<path d="M8 5L4 9l4 4"/><path d="M4 9h10a5.5 5.5 0 0 1 0 11H9"/>` | Refund |
| `ReturnBoxIcon` | `<path d="M4 8l8-4 8 4v9l-8 4-8-4z"/><path d="M16 12.5H8.5M11 10l-2.5 2.5L11 15"/>` | Return |
| `BankIcon` | `<path d="M3 10l9-6 9 6z"/><path d="M6 10v7M10 10v7M14 10v7M18 10v7M3 20h18"/>` | Bank dispute, bank account |
| `WalletIcon` | `<path d="M18 7V4L5.5 6.5A2 2 0 0 0 4 8.5V18a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2H5"/><path d="M16 13.5h.01"/>` | Earnings, payouts |
| `KeyIcon` | `<circle cx="8" cy="15.5" r="4"/><path d="M11 12.5L20 4M16 8l3 3"/>` | Licence, sign-in |
| `SignOutIcon` | `<path d="M13 4H5v16h8"/><path d="M10 12h11M17 8l4 4-4 4"/>` | Sign out |
| `ClockIcon` | `<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>` | Waiting, deadlines |
| `PaperclipIcon` | `<path d="M20 11.5l-8 8a5 5 0 0 1-7-7l8.5-8.5a3.3 3.3 0 0 1 4.7 4.7l-8.5 8.5a1.7 1.7 0 0 1-2.4-2.4L15 7.5"/>` | Add a file |
| `AlertIcon` | `<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17h.01"/>` | Late, failed |
| `BlockIcon` | `<circle cx="12" cy="12" r="9"/><path d="M5.6 5.6l12.8 12.8"/>` | Turned down, blocked |
| `ReplyIcon` | `<path d="M9 6l-5 5 5 5"/><path d="M4 11h9a7 7 0 0 1 7 7v1"/>` | Requests |
| `PauseIcon` | `<path d="M9 5v14M15 5v14"/>` | Paused |
| `BellIcon` | `<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 21h4"/>` | Emails you get (SS-23) |
| `HandoverIcon` | `<path d="M4 8h14M14 4l4 4-4 4"/><path d="M20 16H6M10 12l-4 4 4 4"/>` | Hand a site over (phase 4) |

Copy the same paths from `ui/src/atoms/icons.tsx` under the app's names, never import ui for an icon: `DownloadIcon` (:196), `DocumentIcon` (:284), `SendIcon` (:83), `EmailIcon` (:71), `TicketIcon` (:173, phase 5), `BookIcon` (:278, phase 5).

Add to ui's file, for the order page: `RefundIcon`, `ReturnBoxIcon`, `BankIcon`, `TruckIcon` (from the app's :195), `AlertIcon`, `BlockIcon`, `ReplyIcon`, `PaperclipIcon`. Same paths.

Selling's menu (SS, 11 section 1.1) uses, in its order: `CheckIcon`, `ChartIcon`, `InboxIcon`, `BagIcon`, `PencilIcon`, `CalendarIcon`, `UserIcon`, `BankIcon`, `StoreIcon`, `ChatIcon`, `UsersIcon`, `CardIcon`, `LockIcon`, `PagesIcon`, `PinIcon`, `TruckIcon`, `BulletListIcon`, `BellIcon`. No two in one group are alike.

`StatusIcon` names map to: check `CheckIcon`, clock `ClockIcon`, refund `RefundIcon`, bank `BankIcon`, truck `TruckIcon`, return `ReturnBoxIcon`, calendar `CalendarIcon`, chat `ChatIcon`, pencil `PencilIcon`, alert `AlertIcon`, block `BlockIcon`, wallet `WalletIcon`, users `UsersIcon`, store `StoreIcon`, bag `BagIcon`, pause `PauseIcon`, reply `ReplyIcon`, lock `LockIcon`. No `lucide-react` in the app or buyer site.

### 9.2 Pictures and files

| Asset | State | Size | File |
|---|---|---|---|
| Logo, icon and word | exists | | `app/src/components/levuche-logo.tsx` |
| Favicon, Apple icon, 192, 512, maskable | exist | as named | `app/public/`; the buyer Worker bundles the same files, not copies |
| Buyer site manifest | to write, phase 2 | | `app/buyer/public/site.webmanifest`: today's with `"name": "Levuche purchases"`, `"short_name": "Purchases"`, `"start_url": "/purchases"`, `"background_color": "#F6F7FD"`. The page's Content-Security-Policy has `manifest-src 'self'` (40-infra 3.6), or the browser refuses it. The tag is `<link rel="manifest" href="/site.webmanifest" crossorigin="use-credentials">`: without the last part a browser fetches it with no cookies, and on dev Cloudflare Access answers with a redirect to its own host, which the policy blocks |
| Share picture for `buyer.levuche.com/` | to make, phase 2 | 1200 x 630, under 200 KB | `app/buyer/public/share.png`, from `design/brand/social/template/make.py --theme dark --eyebrow "Your purchases" --title "Everything you bought, in one place"`. Every other page there has none |
| Email logo | to make, phase 1 | 280 x 74 | `app/public/email/levuche-logo-on-dark.png` |
| Email heroes | exist, 8 | 1200 x 400 | `design/brand/email/html/heroes/` |
| Seller's picture on the buyer site | the site's profile picture | shown at 40 and 28 | From the `STORES` binding; only from `app.levuche.com`, asked as `?w=400` (the smallest copy `app/src/lib/serve-picture.ts:110` makes), `width` and `height` set, `loading="lazy"`, `decoding="async"` |
| Product picture | **not used** on orders, purchase rows, request forms or emails (M85) | | On `/buy` and SB-01's head it stays, as today |
| Boards in `design/canvas` | to draw before their phase | | `BuyerSiteFlow` (2), `EarningsFlow` (2), `SellingInboxFlow` (3), `BuyersFlow` (3), `CloseSiteFlow` (1), `OrderPageFlow` (1). The sketches in 4.6 and this file's tables are enough to build from; the boards record what was built |

## 10. Fixes F1 to F33

Phase 0 rows ship as three releases, in this order: `@levuche/kit`, `@levuche/ui`, then the app. "Test" names the check that would have caught it.

| # | Exact change | File | Phase | Test |
|---|---|---|---|---|
| F1 | Pages with no look use `LEVUCHE_PAGE_THEME` | section 5's table | 0 | section 5's tests |
| F2 | `aria-[current=page]:border-lv-brand` → `aria-[current=page]:border-lv-primary` | `SEL/selling-menu.tsx:155` | 0 | Lint rule 1; dark picture at 390 |
| F3 | `before:bg-lv-brand` → `before:bg-lv-primary` | `AUI/sub-menu.tsx:72` | 0 | Lint rule 1 |
| F4 | `bg-lv-success border-lv-success text-white` → `… text-lv-surface`; then `StepList` replaces the list | `SEL/setup/page.tsx:110` | 0, then 1 | Lint rule 2; axe on setup in dark |
| F5 | Take out `transition-opacity hover:opacity-90`. Add for a real mouse: `solid`: `[@media(hover:hover)]:hover:shadow-[inset_0_0_0_2px_var(--site-on-button)]`; `outline`, `soft`: `[@media(hover:hover)]:hover:underline underline-offset-4`. `active:translate-y-px motion-reduce:active:translate-y-0` for all. At 90% white words on the starting colours fall to 4.08 to 4.49; now nothing fades | `ui/src/atoms/button.tsx:78` | 0 | ui spec: hover each starting colour, computed `opacity` is 1 |
| F6 | **A note, never a stop** (M84). Two new pairs in `PAIRS`, `text2` on `surface2` "Softer text on chips and inner panels" and `link` on `surface2` "Links on chips and inner panels", both 4.5 and `level: 'note'`. `contrastIssues` leaves notes out unless asked, so Publish and an agent's publish refuse nobody they let through today. Code and callers: 10.1. Fix the look Terminal light (`ui/src/system/looks.ts:200`): `surface2` #E6F4E8 → #EDF8EF, for new pages; saved designs keep theirs. In `BuyerAccount` and `app/src/components/page-account-view.tsx:82` the empty box's words become `text-site-text` | `ui/src/system/contrast.ts:94-172`; `app/src/lib/accessibility.ts`, `design-check.ts` | 0 | 10.1's tests |
| F7 | `email-shell.ts` (8.4) | `app/src/lib/selling/buyer-access-email.ts`, `buyer-emails.ts` | 1 | 8.4's tests |
| F8 | `connect-appearance.ts` and `update`; until then `key={resolvedTheme}` on Stripe parts with no open form | `SEL/seller-screens.tsx`; BuildBase SDK | 1 | e2e: change the device to dark on SS-14, the stand-in part gets the dark set |
| F9 | ui's `BuyerAccount` learns the kinds `shipped, service, tip, other` (icons Bag, Pen, Coffee, Document), a `money` line, `older` and `newer` links, `states` from `statusLook`, and a slot for "Pages you share". Rows show the kind's icon, no picture. The app passes it `bought` and drops its own `Purchases` and `PurchaseRow` | `ui/src/organisms/buyer-area.tsx:457`; `app/src/components/page-account-view.tsx:59-168` | 0 (ui), 1 (app) | `sites/src/account.test.ts` still passes; picture before and after |
| F10 | `Badge`: weight `font-semibold`, `px-2.5`, `max-w-full [overflow-wrap:anywhere]`. No new tone: a strong status is today's `tone="solid"` (`bg-site-button text-site-on-button`). `StatePill` and the app's span go | `ui/src/atoms/text.tsx:81-103`, `buyer-area.tsx:111`, `page-account-view.tsx:152` | 0, 1 | No `rounded-full` span outside `Badge` in either file |
| F11 | Export `siteTextLink = 'text-site-link min-h-control inline-flex items-center gap-1 self-start text-sm font-semibold underline underline-offset-2'` and use it at every link that stands alone | `ui/src/atoms/link.tsx`; `ui/src/organisms/checkout.tsx:211, 615, 1656, 2083`; `app/src/components/order-view.tsx:365, 657, 680`; `seller-contact-lines.tsx:8` ("Write to", not the ones inside a sentence); `buy-view.tsx:439`; `program-view.tsx:83, 125`; `page-account-view.tsx:28` | 0, 1 | e2e on `/order` at 390: each lone link is at least 44 tall |
| F12 | `Field`: `id` is passed by every form with `FormErrors` (4.3); error gets an 18 px `AlertIcon`, `text-site-danger`, `flex items-start gap-1.5`; the input with `aria-invalid` gets `border-site-danger`. `FormNotice` the same for `error`. `--site-danger` computed (2.3). The order page's alert lines get the icon | `ui/src/molecules/field.tsx:112-120`, `form-notice.tsx`, `ui/src/atoms/input.tsx:8`, `ui/src/system/theme.tsx:416`; `app/src/components/order-view.tsx:507, 524` | 0, 1 | ui spec: danger is 4.5 or more on `bg` and `surface` of every look and preset |
| F13 | `SiteInput` with `Field`'s label and hint; drop `uppercase` and the `box` constant. The code is still saved in capitals by the server | `app/src/app/affiliates/join/[programId]/page.tsx:241, 290-303` | 1 | axe and layout on SB-20 |
| F14 | Checkbox: `accent-site-button size-5.5`, its label `min-h-control flex items-center gap-3`. PayPal box: `Card`, title `font-app-display text-app-title`, `font-app` | same file `:276-284`; `how-paid.tsx:41-46` | 1 | same |
| F15 | 6.1's values | kit `buildbase.css`; `app/src/app/globals.css:60-124` | 0 | `sdk-theme.spec.ts`, kit test |
| F16 | Website imports the same kit file, its copy goes | `website/src/app/globals.css:49-97` | 0 | grep: `.saas-os-ui {` only in kit |
| F17 | Overview's orders: `StatusChip` from `mainStatus` | `SEL/page.tsx:154` | 1 | e2e: `[data-chip]` on both screens with the same word |
| F18 | Dates on buyer pages through `buyerDate(iso, { style, zone, locale })` (4.9): `'sentence'` "8 December 2026", `'short'` in rows "8 Dec 2026". `policyDate` calls it. `how-paid.tsx:64` through `formatDay` with `'sentence'` | new `ui/src/system/dates.ts`, `ui/src/organisms/policy.tsx:27` (0); `app/src/components/order-view.tsx:297`, `page-account-view.tsx:116`, `ui/src/organisms/buyer-area.tsx:89`, `how-paid.tsx:64` (1) | 0, 1 | `dates.test.ts`; lint rule 9 |
| F19 | `words={await wordsForPage(design)}` to `BuyView`, `OrderView`, `BuyerAccountView`, `ProgramView`, on to `CreatorPage` (it takes `words`). Levuche's own sentences on these pages stay English until they're translated: wrap those blocks in `lang="en"` when the page's language isn't English | `app/sites/src/render.tsx:890-1091` | 1 | `serve.test.ts`: a Hindi page's order has Hindi ui words and `lang="en"` on ours |
| F20 | Whole screen: `EmptyState kind="error"` with `TryAgain` (4.5). A part: `Banner tone="err"`. A field: `error`. A press: toast `err` | the 24 places `rg 'role="alert"' SEL/` lists today: `screen.tsx:143`, `seller-screens.tsx:103, 242`, `orders-table.tsx:555`, `products-table.tsx:632, 647, 683`, `download-files.tsx:61, 150, 194`, `new-call.tsx:176`, `setup/page.tsx:215, 350`, `emails/page.tsx:64`, `order-shipping.tsx:186, 214, 218`, `service-setup.tsx:179, 232, 286`, `requests/[orderId]/page.tsx:69`, `requests/[orderId]/request-work.tsx:108`, `affiliates/program-form.tsx:183` | 1 | grep: no `<p role="alert"` under `SEL/` |
| F21 | Appearance choice | 1.3; 1.4 | 1, 2 | 1.3's test; buyer spec sets each cookie |
| F22 | Layout and axe for `/buy` (each type), `/order` (each state), `/access`, `/account`, `/affiliates`, closed page, error pages, for a light, a dark and an auto creator, and with no look. All six widths light, 390 and 1280 dark. Long words: a name of 60 letters with no space in every field that holds a person's, seller's or product's name. From phase 1 the checks of 4.7 | `app/e2e/layout.spec.ts`, new helper `themedCreators()` in `app/e2e/live-page.ts` | 0 | itself |
| F23 | `buttonClasses('outline'\|'quiet')` and `look="outline"\|"quiet"` → `Button`, `ButtonLink` with `secondary`, `ghost`. Under `SEL/` in phase 1, then delete `buttonAliases` once the count is 0 everywhere | about 48 files; most in `SEL/products-table.tsx`, `SITE/edit/` | 1 | Lint rule 6 |
| F24 | Group title: `text-app-small text-lv-text-3 m-0 px-3 pb-1.5 font-semibold`, no `tracking`, no `uppercase`. Its links gain `pointer-coarse:min-h-11`, and `title` of a group becomes optional | `AUI/sub-menu.tsx:59, 69` | 0 | Lint rule 8; `layout.spec.ts` with touch at 1024: each item 44 tall |
| F25 | `OrderNumber` | `SEL/page.tsx:130`, `SEL/orders-table.tsx:150` | 1 | grep: no `text-[0.8125rem]` |
| F26 | `text-sm` → `text-app-body` | `SEL/bookings/page.tsx:64` | 1 | Lint rule 5 |
| F27 | `border-2 p-3` → `border p-4` | `ui/src/molecules/order-details.tsx:349` | 0 | picture |
| F28 | `bg-white` → `bg-lv-surface-2` | `app/src/components/buyer-preview.tsx:56` | 1 | Lint rule 2 |
| F29 | `border-lv-brand` → `border-lv-primary` | `SITE/edit/section-picker.tsx:274`, `design-panel.tsx:126`, `arrange-board.tsx:527` | 0 | Lint rule 1 |
| F30 | Same kit tag in app and website, set in the same release | both `package.json` | 0 | A step in `levuche-release` compares them |
| F31 | The older half of the skill gets the heading "levuche.com only". Dashboard rules point here. Remove "Never a side menu", mark the 3 px ring and pill buttons as levuche.com's | `design/.claude/skills/levuche-design-system/SKILL.md` | 0 | read by a person |
| F32 | Our own chip in place of the SDK's badge; `restricted` and stopped payouts `fix`, `action_needed` `draft` | `SEL/seller-screens.tsx` and SS-14 | 1 | `statuses.test.ts` |
| F33 | Drop `font-semibold` wherever `text-app-display` stands: 24 places in 20 files | `rg 'text-app-display' app/src` | 1 | Lint rule 7 |

F6's new Terminal colour is checked: link #15803D on #EDF8EF is 4.6:1 (4.41 before). It is the only look or preset that fails the two new pairs.

### 10.1 F6: contrast notes, the code

```ts
// ui/src/system/contrast.ts
const PAIRS: readonly { fg: ColorKey; bg: ColorKey; needed: number; label: string; level?: 'note' }[] = [
  /* today's eleven, unchanged */
  { fg: 'text2', bg: 'surface2', needed: TEXT_CONTRAST, label: 'Softer text on chips and inner panels', level: 'note' },
  { fg: 'link', bg: 'surface2', needed: TEXT_CONTRAST, label: 'Links on chips and inner panels', level: 'note' },
];
export type ContrastIssue = { /* as today */ level?: 'note' };

/** Notes (pairs that only advise) come only when asked for: nothing may be refused for one. */
export function contrastIssues(theme: SiteTheme = {}, { notes = false }: { notes?: boolean } = {}): ContrastIssue[] {
  const issues = inBoth(theme, oneContrastIssues);
  return notes ? issues : issues.filter(({ level }) => level !== 'note');
}
```

`oneContrastIssues` takes `level` from the pair and puts it on the issue (`...(level ? { level } : {})`). `sectionContrastIssues` filters notes out the same way, so what it answers today doesn't change. `fixContrast` calls `contrastIssues` without `notes`, so "Fix all" changes no more than today.

| Caller | Asks for notes | What happens |
|---|---|---|
| `designProblems` (`app/src/lib/publish.ts:85`), and through it the Publish press (`SITE/publish/actions.ts:223`) and an agent's publish (`app/src/lib/agent/live-actions.ts:102`) | **no** | As today |
| `accessibilityNotes` (`app/src/lib/accessibility.ts:99`), the list in the editor and on Publish that never holds a publish back | yes, for the page's design | One line for each colour to change: `kind: 'colour'`, `blockId: null`, `label: 'Design'`, `setting: 'colors.<key>'` or `'darkColors.<key>'`, `advice: true` (new optional field). Words: "Softer text on chips and inner panels reads at 4.1 to 1, and needs 4.5 to 1. #3f3f46 would work." |
| `check_design` (`hardToUseFindings`, `app/src/lib/design-check.ts:361`) | through those notes | A note with `advice` has `severity: 'low'`, so `ready` (no high, no medium, `app/src/lib/agent/check-design-tool.ts:88`) stays true; `fix` for a note with no `blockId` reads "set_design with {setting} as a colour that reads." |
| ui's test of the looks and presets, `app/src/lib/design.test.ts:209-240` | yes | What we ship passes them all |

Tests: a saved design that fails only the new pairs publishes, by a person and by an agent; it shows two notes in the editor and `ready: true`; the same design failing `text` on `bg` is refused as today; `contrastIssues(theme)` gives the same list before and after for each design in the fixtures.

## 11. Lint rules

ESLint **replaces** an earlier `no-restricted-syntax` for the same file instead of adding to it, so a second block would silently switch off today's tooltip rules (`app/eslint.config.mjs:13`). Keep every selector in one list, `const LV_RULES`, and spread it into each block. Each class rule is written twice, for `Literal[value=/…/]` and `TemplateElement[value.raw=/…/]`.

| # | Bans | Where | Except |
|---|---|---|---|
| 1 | `(bg\|text\|border\|outline\|ring\|fill\|stroke)-lv-brand` not followed by `-soft` | `src/`, `sites/`, `buyer/` | `levuche-logo.tsx`, `page-badge.tsx` |
| 2 | `(bg\|text\|border)-(white\|black)` | same | QR boxes `SITE/short-links.tsx:191`, `SITE/edit/page-strip.tsx:688`; page frames `SITE/view/view-frame.tsx:82`, `SITE/publish/before-after.tsx:181`, `src/app/showcase/showcase-view.tsx:349`, each with a line that says why |
| 3 | `-[#…]` colours in a class, and Tailwind's palette (`-(slate\|gray\|zinc\|red\|…)-\d`) | same | none |
| 4 | `border-site-border` on `input`, `textarea`, `select`; `text-site-(text-2\|link)` in one string with `bg-site-surface-2` | `src/components`, `sites/`, `src/app/affiliates` | none |
| 5 | `text-(xs\|sm\|base\|lg\|xl\|\dxl)`, `rounded-(sm\|md\|lg\|xl\|\dxl)`, `text-[…rem]`, `text-[…px]` | `AUI/`, `DT/`, `SEL/`, `buyer/`, `components/buyer-site/` | `fieldBox` (`text-base`, for iPhone) |
| 6 | `buttonClasses('outline'\|'quiet')`, `look="outline"\|"quiet"` | `SEL/`, `AUI/`, `buyer/`, then all of `src/` | `button.test.ts` |
| 7 | `text-app-display` with `font-semibold` | `src/` | none |
| 8 | `uppercase` or `tracking-` in a class | `AUI/`, `DT/`, `SEL/`, `buyer/` | the join code hint, none after F13 |
| 9 | `new Intl.DateTimeFormat`, `toLocaleDateString`, `toLocaleTimeString`, `toLocaleString` | `src/components`, `src/app`, `sites/`, `buyer/` | `src/lib/app-dates.ts`, `table.ts`, `billing.ts`, `local-time.tsx` |
| 10 | Raw `z-\d`, `z-[\d` | `src/app/(app)`, `buyer/` | none |
| 11 | `no-restricted-imports`: `next/*`, `next-themes` | `AUI/`, `DT/`, `icon-button.tsx`, `sheet.tsx`, `components/buyer-site/`, `buyer/` | none |
| 12 | `no-restricted-imports`: `lucide-react` | all | none |
| 13 | `no-restricted-imports` in the buyer site: the barrels `@/components/app-ui`, `@/components/data-table`; `@buildbase/sdk/react`; 4.1's "not allowed" files | `buyer/`, `components/buyer-site/` | none |
| 14 | JSX `onClick`, `onChange`, `useState`, `useEffect`; `<script` other than the one `/buyer.js` tag in `render.tsx`; inline handlers and `javascript:` | `buyer/`, `components/buyer-site/` | `buyer/src/buyer.js` itself, plain browser code |
| 15 | A `tone="…"` written by hand on `StatusChip` | `SEL/`, `buyer/`, `components/buyer-site/` | none: it comes from `statusLook` |
| 16 | A `Button`, `ButtonLink` without `wrap` whose words come from a key that holds `{seller}`, `{buyer}`, `{name}` or `{ownerName}`. A unit test, not ESLint: `app/src/lib/selling-copy/names-in-buttons.test.ts` lists those keys and reads the files that use them | all of `src/`, `buyer/` | none |
| 17 | `(lg\|xl\|2xl):(grid-cols\|flex-row\|w-\|max-w-\|order-\|sticky)` | `SEL/` | `selling-menu.tsx`, `layout.tsx`: the menu itself follows the window |
| 18 | `formatPrice` | `SEL/` but `products-table.tsx`, `product-sheet.tsx` and the sale card; `components/order-view.tsx`, `page-account-view.tsx`, `fan-earnings.tsx`, `components/buyer-site/`, `AUI/` | none: `formatMoney` |

A rule goes in as an error in the same pull request that brings its count to 0 in its folders. No rule goes in as a warning. ui gets rules 2 and 3 for `ui/src`, except the tokens and presets files, and rule 9 for `ui/src/organisms` and `ui/src/molecules`, except the parts that draw clocks and calendars today (`buy-times`, `slot-picker`, `booking-embed`, `event-card`, `countdown`, `local-time`, and the time of day in `checkout`).

## 12. What every pull request must pass

It applies to anything a person sees. The author does it; the reviewer reads the evidence and doesn't take "tests pass" for "it looks right".

| # | Check | Passes when |
|---|---|---|
| 1 | Read first | `levuche-design-system`, `levuche-brand`, `levuche-ui-review`, `levuche-selling`, `app-roles`, and this file's parts for the screen |
| 2 | Reuse | No new part that 4.3 or 4.4 already has. A new one is in the set, the gallery or Storybook, with a test |
| 3 | Layout check | `npx playwright test e2e/layout.spec.ts --project=desktop`. The new screen is in the list: 320, 390, 768, 1024, 1280, 1440 light; 390 and 1280 dark. `stress` on every word from a seller, buyer or BuildBase. Never loosened |
| 4 | Accessibility check | `e2e/a11y.ts` clean, light and dark |
| 5 | Keyboard | Tab through it once: order as read, ring always seen, Escape closes, focus comes back |
| 6 | Screen reader | One `<h1>`, headings in order, each button named by what it does ("Get your files: Presets 2"). A page drawn afresh after a press starts at its notice or its error summary (focus is on it and the title begins with it); a change inside the dashboard is read out once by its live region |
| 7 | States | Every state the screen's row in 10 or 11 lists: loading, nothing, one, 25 and more, very long names (60 characters, no spaces), two currencies (each amount with its code), ¥, a clock on its last day and one just passed, error of the whole and of a part, no access, changed meanwhile |
| 8 | No script | Creator pages and buyer site with JavaScript off, whole task done, back button works, double press harmless. On the buyer site also with `/buyer.js` blocked: nothing missing but comfort, no control that does nothing |
| 9 | Themes | Dashboard and buyer site: Match device, Light, Dark. Buyer pages: light, dark and auto creators, and no look |
| 10 | Zoom | 200% text and 400% zoom at 1280: nothing lost |
| 11 | Words | Every sentence is a key in `selling-copy.ts` and matches 50-messages.md. Curly apostrophes, no banned word |
| 12 | Status | Words and tones from `statuses.ts` only, by `statusKey` then `statusLook` |
| 13 | Privacy | Emails, names, addresses, order links masked with `data-clarity-mask`; no token in the page's head |
| 14 | Pictures | Before and after, 390 and 1440, light and dark, in the pull request, with the layout check's result |
| 15 | After merge | The same look on dev, and on production after release. An email: a real test send (8.3) |
| 16 | Learned something | The rule goes into the skill in `Levuche/design` in the same change |

**Order of work in phase 0:** (1) kit: `buildbase.css`, version step; (2) ui: `dates.ts` (4.9), F5, F6, F9 to F12, F27, icons, `siteTextLink`, `PageNotice`; (3) app: `AUI/link.tsx`, `NextLinks`, `app-ui.css`, icons, `statuses.ts`, `order-parts.ts`, `formatMoney`, `shortName`, `wrap` on buttons, `levuche-page-theme.ts`, F1 to F4, F15, F24, F29; (4) `themedCreators()` and F22; (5) lint rules 1, 2, 3, 7, 8, 11, 12 as their counts reach 0; (6) F16, F30, F31 in website and design. Phase 0 changes three things people read, all on creators' pages, and stops nobody from publishing: a policy's "last updated" date turns from "December 8, 2026" to "8 December 2026" on English pages, a page of Terminal light made from then on has a slightly lighter chip, and the editor's list may show a new note about faint colours.
