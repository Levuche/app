---
name: app-editor-dashboard
description: The Levuche app's screens and how they are laid out - app shell and header, the sites list, the site overview (dashboard), the page editor (blocks list, settings panel, preview with phone/tablet/desktop, EditMode and BlockFrame), the Publish screen, Make a site, staff screens - with their files, layout classes, sizing presets, shared buttons and icons, saving, and the layout decisions the owner made. Use before changing or adding any screen, panel, card, button or layout in the app.
---

# App screens: dashboard and editor

Read `levuche-design-system` for tokens and presets and `levuche-brand` for
copy. Issues: overview #25 (polished #73, #76), editor #20 (#52, #73, #74),
publish #21, first run #18. Docs: `docs/SITES.md`.

## Routes

| Route                           | File(s) in `src/app/`                        | What                                                         |
| ------------------------------- | -------------------------------------------- | ------------------------------------------------------------ |
| `/`                             | `(app)/page.tsx`                             | 0 sites → `/new`; 1 → its overview; more → "Your sites" grid |
| `/new`                          | `(app)/new/{page,new-site-form,actions}.tsx` | name + handle with live check, `createSite`                  |
| `/sites/[workspaceId]`          | `(app)/sites/[workspaceId]/page.tsx`         | **overview (the dashboard)**                                 |
| `/sites/[workspaceId]/edit`     | `edit/{page.tsx,page-editor.tsx,actions.ts}` | page editor                                                  |
| `/sites/[workspaceId]/publish`  | `publish/{page.tsx,actions.ts}`              | checks, buy, publish, versions, preview link                 |
| `/sites/[workspaceId]/policies` | `policies/{page,policies-form,actions}.tsx`  | the creator's policy links (#10); viewers see them read-only |
| `/staff`, `/staff/reports/[id]` | `(app)/staff/…`                              | moderation (staff only)                                      |
| `/report/[handle]`              | `report/[handle]/…`                          | public report form, no sign-in                               |
| `/draft/[token]`, `/preview`    |                                              | private draft, sample page                                   |

## Shell

- `src/app/layout.tsx`: ThemeProvider (`data-lv`), BuildbaseProvider,
  `@buildbase/sdk/css` then `globals.css`; body `bg-lv-bg text-lv-text`.
- `(app)/layout.tsx`: 56 px header `px-gutter flex h-14 items-center
justify-between gap-4 border-b border-lv-border` with the `levuche`
  wordmark, `SiteSwitcher` (Buildbase workspace switcher kept in step with
  `/sites/<id>`), `AccountMenu` (native `popover`: Account, Security and
  devices, Cookie settings, Sign out). Text is `text-copy` from here down.
- Simple pages (sign in, errors, 404): `PageShell`, centred `max-w-form`.

## Layout rules

- Standard screen: `<main className="px-gutter max-w-layout py-page mx-auto
flex w-full flex-1 flex-col gap-6">`. Form step: `max-w-form`. Editor:
  `max-w-[1600px]`.
- Type: one `h1.text-title` per screen (`text-title-lg` for a step on its
  own), `h2.text-section` inside, `text-item` for card titles. These
  presets go in plain `className` strings, never through `cn()`.
- Card: `bg-lv-card border-lv-border rounded-box p-box flex flex-col gap-3
border-2`.
- Status badge: `inline-flex items-center gap-1.5 rounded-full px-3 py-1
text-sm font-bold`; live `bg-lv-success-bg text-lv-success`, draft
  changes `bg-lv-accent-soft text-lv-on-accent-soft`; `data-status`.
- Buttons: `buttonClasses('primary'|'outline'|'quiet'|'danger')` from
  `src/lib/button.ts` on `<button>` or `<Link>`. One primary action per
  area.
- Icon-only controls: `IconButton` / `IconLink`
  (`src/components/icon-button.tsx`) with `label` (screen reader) and
  optional short `tip` (tooltip on hover and focus). Icons from
  `src/components/app-icons.tsx` (24 px box, 2 px stroke).
- Group actions and settings into cards, never a column of loose pills.
- Every section has a heading (`aria-labelledby`); outcome lines are
  `role="status"`; toggles use `aria-pressed`.

## Overview (`/sites/[workspaceId]`)

- Top row: `h1` site name + status badge ("Live, version N", "Not live
  yet", "Offline", "Paused by Levuche"; from `src/lib/site-status.ts`) and
  "Draft has changes"; actions: primary "Edit your page" (editors), outline
  "Publish" (viewers see quiet "Versions").
- `PausedNotice` when paused.
- Grid `grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_300px]`. Left
  cards: "Your link" (address + open and copy icon buttons, the copy one is
  `CopyAddress` in `src/components/copy-address.tsx`, shared with Publish),
  "Settings"
  (role sentence + `OpenSiteSettings`: name, picture, teammates, billing),
  "Your policies" (which policy links the page has, and "Add policies" /
  "Change policies" / "See policies" for viewers),
  "Take your page down" / "Bring your page back" for admins. Right:
  `<aside aria-label="Preview" className="hidden flex-col gap-3 lg:sticky
lg:top-4 lg:flex">` with `PagePreview`.
- `page-preview.tsx` draws the page at 390 px and scales it into a
  300×520 box, inside `<PreviewMode>`, `aria-hidden` **and** `inert`, with
  a bottom fade.

## Editor (`/sites/[workspaceId]/edit`)

- Header: back `IconLink`, `h1` "Edit your page", "Changes save as you go.
  Visitors see them once you publish.", primary Publish link.
- `page-editor.tsx`: `flex flex-col gap-6 lg:flex-row lg:items-start
lg:gap-8`.
  - Left (`w-full lg:max-w-md xl:max-w-lg`): blocks list with save status
    (`[data-save]`), rows with up/down/remove icon buttons and an inline
    "Remove X?" confirm, "Add a block", then the selected block's settings
    card with a `<details>` "Look" group.
  - Right (`flex-1 lg:sticky lg:top-4`): screen switch (icon buttons with
    `aria-pressed`), preview at phone 390, tablet 820, desktop 1200 max
    width, scrolls inside `lg:max-h-[calc(100dvh-7rem)]`. **Sticky goes on
    the preview column, not the long settings column.**
  - The preview is `@levuche/ui` `<EditMode onEdit onPick readValue>`; each
    block sits in `<BlockFrame>` (drag, move, duplicate, settings, delete,
    insert below). Read-only users get `<PreviewMode>` and no frame
    handlers. The editor owns the block list and undo; blocks never draw
    their own editor buttons.
- Blocks offered: `EDITOR_BLOCKS` in `src/lib/blocks.ts` (creator-header,
  social-icons, link-list, text-block, site-image). The settings panel is
  generated from ui's registry (`blockInfo`, `LOOK_SETTINGS`); a new ui prop
  shows up by itself. Fields carry `data-setting` paths;
  `src/lib/edit-paths.ts` reads and sets values by path, so a part picked on
  the page focuses its field.
- Saving: debounce 700 ms per block, `beforeunload` warning while pending,
  actions return `EditResult`. Limits: 60 blocks a page, 20,000 chars a
  block.
- Pictures: shrunk in the browser to WebP, one-time upload token, re-read
  and stripped on the server, stored in R2 (see `app-data`).
- `creator-header` renders `headingAs="p"` in the app so the screen's h1
  stays unique; creator pages inside the app reset to `text-base`.

## Policies (`/sites/[workspaceId]/policies`)

`max-w-form` step: a box per policy (`type="url"`, `noValidate`, so the
server's message is the one shown), hint under each label, errors per box
with `aria-invalid`, `role="status"` / `role="alert"` scoped to the form
(`aria-label="Your policy links"`). `savePolicies` checks `SITE_EDIT`.
`PrivacyReminder` (`src/components/privacy-reminder.tsx`) shows on the
editor and on Publish when a block sells or collects details and there's no
Privacy policy link; it never hides Publish.

## Publish (`/sites/[workspaceId]/publish`)

`publishProblems(draft)` lists "Needs a fix" items linking to
`edit?block=<id>`; Publish shows only when none. Then the buy box if not
paid (`levuche-sign-in-billing`), publish form with optional note (≤200),
versions with "Make live", private preview link toggle. Outcome via
`?done=`.

## Decisions the owner made (keep them)

- The app uses the product scale (20/17/15 px), not levuche.com's page
  scale (app#62).
- Actions at the top of the overview, link row with icon buttons, settings
  as icons with tooltips, phone preview on the right (#73).
- Editor: icon rows for block actions, a segmented screen switch, preview
  stays in view while settings scroll (#73), edit in place on the preview
  (#74).
- Don't redesign Buildbase screens (account, teammates, billing); open them.

## Checking your change

`npm run check`, `npm test`, `npm run e2e:build && npm run e2e`, then on
app-dev after merge: phone and desktop, light and dark, signed in
(`levuche-live-check`). Test hooks: `data-save`, `data-editor-block`,
`data-preview-screen`, `data-status`, `data-overview-preview`,
`data-setting`. Copy tests: grant `clipboard-read`/`clipboard-write`
and scope the status to `getByRole('region', { name: 'Your link' })`
(`e2e/sites.spec.ts`). `CopyAddress` empties its status line before
saying "Copied." so a second press is heard (app#79).

## When you learn something

Add layout decisions and traps here in the same PR (see `levuche-skills`).
