---
name: app-editor-dashboard
description: The Levuche app's screens and how they are laid out - app shell and header, the sites list, the site overview (dashboard), the page editor (blocks list, settings panel, preview with phone/tablet/desktop, EditMode and BlockFrame), the Publish screen, Make a site, staff screens, the public Help screen and its guides in docs/help - with their files, layout classes, sizing presets, shared buttons and icons, saving, and the layout decisions the owner made. Use before changing or adding any screen, panel, card, button or layout in the app.
---

# App screens: dashboard and editor

Read `levuche-design-system` for tokens and presets and `levuche-brand` for
copy. Issues: overview #25 (polished #73, #76), editor #20 (#52, #73, #74,
paste a link #12), publish #21, first run #18, help #37. Docs:
`docs/SITES.md`, `docs/help/`.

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
| `/help`, `/help/[guide]`        | `help/{layout,page}.tsx`, `help/[guide]/…`   | public help guides from `docs/help/`, with search            |

## Shell

- `src/app/layout.tsx`: ThemeProvider (`data-lv`), BuildbaseProvider,
  `@buildbase/sdk/css` then `globals.css`; body `bg-lv-bg text-lv-text`.
- `(app)/layout.tsx`: 56 px header `px-gutter flex h-14 items-center
justify-between gap-4 border-b border-lv-border` with the `levuche`
  wordmark, `SiteSwitcher` (Buildbase workspace switcher kept in step with
  `/sites/<id>`), `AccountMenu` (native `popover`: Account, Security and
  devices, Help, Cookie settings, Sign out). Text is `text-body` from here
  down. Help is a `<Link>` that hides the popover in its `onClick` (a link
  can't take `popoverTarget`).
- Simple pages (sign in, errors, 404): `PageShell`, centred `max-w-form`.

## Layout rules

- Standard screen: `<main className="px-gutter max-w-layout py-page mx-auto
flex w-full flex-1 flex-col gap-6">`. Form step: `max-w-form`. Editor:
  `max-w-[1600px]`.
- Type: kit's one scale (look A, `levuche-design-system`). One
  `h1.text-title` per screen, `h2.text-lead.font-bold` inside,
  `text-lead font-semibold` for card titles, `text-body` for text,
  `text-small` for hints and badges. No `text-sm`, `text-xs` or 14 px.
- The app's old presets (`text-section`, `text-item`, `text-copy`,
  `rounded-box`, `p-box`) are gone since app#85 and draw nothing. A branch
  started before that must remap them after merging `dev`: `text-section` to
  `text-lead font-bold`, `text-item` to `text-lead font-semibold`,
  `text-copy` to `text-body`, `rounded-box p-box` to `rounded-card p-card`,
  `rounded-xl` to `rounded-tile`. `grep -rnE 'text-(section|item|copy|sm|xs)|rounded-box|p-box' src`
  should find nothing (app#87 merged with them and needed a fix).
- Fields: `border-lv-field-border` (3:1), never `border-lv-border`, which is
  for cards and dividers. Kit sets the focus ring; don't add one.
- Card: `bg-lv-card border-lv-border rounded-card p-card flex flex-col gap-3
border-2`. Inner boxes and fields `rounded-tile`.
- Status badge: `inline-flex items-center gap-1.5 rounded-full px-3 py-1
text-small font-bold`; live `bg-lv-success-bg text-lv-success`, draft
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

## Site menu (#25)

- Overview, Publish and Policies render inside `SiteFrame`
  (`src/components/site-nav.tsx`): a 200 px column menu beside `<main>` from
  `lg`, a wrapping row above it below `lg`. Pass `current`; `narrow` keeps a
  form screen at `max-w-form`. The editor stays full width, without it.
- Menu: Overview, Edit site (editors), Publish (viewers: Versions),
  Policies, Help. `<nav aria-label="Site">`, `aria-current="page"`,
  `[data-site-nav]`. Screens from later releases (inbox, products, sales,
  handle and domain) join when built; team and billing stay Buildbase's
  screens from Settings. No "Back to" links on menu screens.
- In e2e, "Publish" is in the menu, the overview's actions and the first
  steps: scope locators (`getByRole('main')`, the `Site` navigation).

## Overview (`/sites/[workspaceId]`)

- Top row: `h1` site name + status badge ("Live, version N", "Not live
  yet", "Offline", "Paused by Levuche"; from `src/lib/site-status.ts`) and
  "Draft has changes"; actions: primary "Edit your page" (editors), outline
  "Publish" (viewers see quiet "Versions").
- "First steps" card (`first-steps.tsx`, logic in `src/lib/first-steps.ts`):
  claim your address (always done), add your links (`hasOwnContent`: a
  block other than the header with a filled prop), link to your policies,
  publish. Editors only; hidden once all are done. A product and a first
  sale join when selling opens (#28).
- `PausedNotice` when paused.
- Grid `grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_300px]` (xl,
  because the menu takes 200 px from lg). Left
  cards: "Your link" (address + open and copy icon buttons, the copy one is
  `CopyAddress` in `src/components/copy-address.tsx`, shared with Publish),
  "Settings"
  (role sentence + `OpenSiteSettings`: name, picture, teammates, billing),
  "Sharing and search" (`sharing-settings.tsx`, client, #7: scaled
  `SharePicture` preview at 0.25 in a 300×158 box, `aria-hidden` and
  `inert`; title, description, "Tag links to other sites" saved with one
  form via `useActionState(saveSharing)`; a second form "Hide from
  search"/"Show in search" that applies at once; status lines
  `[data-sharing-status]`, `[data-search-status]`; viewers get disabled
  fields and no buttons),
  "Your policies" (which policy links the page has, and "Add policies" /
  "Change policies" / "See policies" for viewers),
  "Take your page down" / "Bring your page back" for admins. Right:
  `<aside aria-label="Preview" className="hidden flex-col gap-3 xl:sticky
xl:top-4 xl:flex">` with `PagePreview`.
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
    handlers. The editor owns the block list; blocks never draw their own
    editor buttons. **There is no general undo yet**: removing asks first,
    and a pasted link's "Added X" note has its own Undo (below).
- Blocks offered: `EDITOR_BLOCKS` in `src/lib/blocks.ts` (creator-header,
  social-icons, link-list, text-block, site-image) are the "Add a block"
  and "Insert a block here" menus. `LINK_BLOCKS` (players, social card,
  calendar, tickets, booking page, map, QR code) are added only from a
  pasted link; `OFFERED_BLOCKS` is both, and is what `isEditorBlock`,
  `blockPanel`, the save actions and `pageBlocks` accept. A block in
  `LINK_BLOCKS` is drawn from `LINK_BLOCK_COMPONENTS` in
  `src/components/page-blocks.tsx` with readyProps as they are. The settings panel is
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

### Pasting a link (#12)

- `src/lib/paste-link.ts` `linkChoices(text)` picks the blocks, best first,
  **only with ui's own checks**: `isSafeHref` (is it a link at all; only
  one absolute http(s) address, no words around it), `embedFor(link, {
youtubeId })` for players, `calendarEmbed`, `ticketsFor`, and
  `socialProfileHref` round-tripped (the platform's address for the handle
  in the link must be the same address) for profiles. Keep no list of
  sites in the app: a site ui doesn't know becomes a link. If a booking or
  map link should be told apart, that parser belongs in ui first.
- One choice (player, calendar, tickets) is added at once; more (profile:
  card or link; any other page: link, booking page, map, QR code) open
  `LinkMenu` (`edit/link-menu.tsx`): `role="menu"` with `menuitem`s named
  by their label and described by their hint, first item focused, arrows,
  Home/End, Escape, Cancel or a click outside close it and focus goes back.
- Where: right after the selected block (the profile when the editor
  opens), at the end when none is. `addAt` returns the new block. The grid
  places it on every screen (`besideLayouts`; a saved arrangement goes
  through ui's `fitLayout`, which adds new blocks at the bottom).
- The paste listener is on `document` and ignores pastes into inputs,
  textareas, selects and contenteditable (the page's own words). The "Or
  paste a link" field in the Add card does the same for touch screens,
  where there's no paste outside a field (`noValidate`, its own error).
- `PastedNotice` (fixed, bottom, `role="status"`): "Added X." with Undo
  (`aria-label` "Undo adding X"), "Add <missing field>" (focuses it) and
  Dismiss; Ctrl/Cmd+Z outside a field also undoes while it shows.
  "Removed X." goes after 5 s. Blocks start with only the link: titles are
  left for the creator (fetching them is #5), so most show "Add what it
  is to show this block." until typed.
- Live pages (levuche.page) run no script and frame nothing (`app-sites`),
  so players, maps, calendars and booking pop-ups show only their cover
  there until that changes. Packs aren't checked by the app yet: the media
  pack's players are offered to everyone.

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

## Help (`/help`, `/help/[guide]`)

- **Public.** `src/app/help/` sits outside `(app)`, with its own header
  (wordmark, "Help", outline "Dashboard"); it calls neither `requireUser()`
  nor `getUser()`. Don't move it under `(app)`: that layout asks for a
  session.
- **Guides are `docs/help/*.md`**, imported as text at build time
  (`turbopack.rules['*.md'] = { type: 'text' }` in `next.config.ts`, types
  in `src/markdown.d.ts`). Nothing reads the disk at run time (the Worker
  has none). A new guide is listed by hand in `src/lib/help-guides.ts`
  (`SOURCES`, in list order); `src/lib/help.test.ts` fails while a file is
  missing there, a guide has no `#` title, first paragraph or "If something
  goes wrong" section, or a link to another guide or heading is broken.
- **Reader** `src/lib/help.ts` (no dependency): headings, paragraphs,
  lists, strong, emphasis, code, code blocks, links. It builds a tree that
  `src/components/help-markdown.tsx` draws as React elements, never
  `dangerouslySetInnerHTML`; HTML in a file is shown as words. Links open
  only for https, `other-guide.md` (→ `/help/other-guide`), `#heading` and
  `/app-path`; anything else keeps its words and loses the link. Straight
  quotes become curly ones outside code. The file's `#` is the screen's h1
  (`text-title`), `##` is h2 (`text-section`), `###` h3 (`text-item`).
- **Search** `searchGuides` matches every word against the starts of words
  (title 3, summary and headings 2, the rest 1), ignoring case, accents and
  apostrophes. `HelpSearch` (client) filters as you type and keeps
  `?q=` in the address with `history.replaceState`; without JavaScript the
  same box is a GET form and the server filters by `?q=`. The count line
  is `role="status"`; the list is `[data-help-guides]`, each card a
  stretched link inside an h2.
- **Links from screens**: `<GuideLink guide="…" />`
  (`src/components/guide-link.tsx`), a quiet "Help" button whose name is
  "Help: <guide title>". Sites list and Make a site → `sites`, overview →
  `sites`, editor → `editing`, publish → `publishing`. A new screen with a
  guide adds one.
- Writing a guide: the voice of the others (plain, short, second person,
  steps, then "If something goes wrong" quoting the screen's own messages).
  Name buttons exactly as the screen does, in bold. Only features that are
  on `dev`. Pictures or recordings of the steps are still to come (#37).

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
`data-setting`, `data-sharing`, `data-share-preview`, `data-search-state`
(`e2e/sharing.spec.ts`), `data-guide`, `data-guide-link`, `data-help-guides`,
`data-link-menu`, `data-pasted-notice`, `data-site-nav`, `data-first-steps`,
`data-step`. Paste in e2e by
dispatching a `ClipboardEvent('paste')` with a `DataTransfer`
(`e2e/paste-link.spec.ts`): headless Chromium doesn't paste on Ctrl+V.

Unit tests that need `@levuche/ui` (it ships `.ts`/`.tsx` with imports
without extensions, which node can't load from node_modules) import
`../test/load-ui.ts` first and then the code under test with `await
import(...)`; `src/test/ui-hooks.mjs` compiles ui's files with the
TypeScript already installed (`paste-link.test.ts`, `page-layout.test.ts`).
App files imported that way use relative `.ts` imports (`blocks.ts` now
imports `./site.ts`). Copy tests: grant `clipboard-read`/`clipboard-write`
and scope the status to `getByRole('region', { name: 'Your link' })`
(`e2e/sites.spec.ts`). `CopyAddress` empties its status line before
saying "Copied." so a second press is heard (app#79).

## When you learn something

Add layout decisions and traps here in the same PR (see `levuche-skills`).
