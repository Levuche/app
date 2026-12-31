---
name: app-editor-dashboard
description: The Levuche app's screens and how they are laid out - app shell and header, the sites list, a site's tabs (Home, Page, Stats, Answers, Sales, Settings), the page editor (blocks list, settings panel, preview with phone/tablet/desktop, EditMode and BlockFrame), the Publish screen, Make a site, staff screens, the public Help screen and its guides in docs/help - with their files, layout classes, sizing presets, shared buttons and icons, saving, and the layout decisions the owner made. Use before changing or adding any screen, panel, card, button or layout in the app.
---

# App screens: dashboard and editor

Read `levuche-design-system` for tokens and presets and `levuche-brand` for
copy. Issues: overview #25 (polished #73, #76), editor #20 (#52, #73, #74,
paste a link #12), publish #21, first run #18, help #37. Docs:
`docs/SITES.md`, `docs/help/`.

## Routes

| Route                                         | File(s) in `src/app/`                                              | What                                                                                          |
| --------------------------------------------- | ------------------------------------------------------------------ | --------------------------------------------------------------------------------------------- |
| `/`                                           | `(app)/(main)/page.tsx`                                            | 0 sites → invitations or `/new`; 1 → its Home; more → "Your sites"                            |
| `/new`                                        | `(app)/(main)/new/{page,new-site-form,example-choice,actions}.tsx` | name + handle with live check, layout or example, `createSite`, Brand                         |
| `/like/<handle>` (public)                     | `like/[handle]/{page,inspired-start}.tsx`                          | "Inspired by @handle" before sign-in (#8), rewrite of `/new?like=`                            |
| `/sites/[workspaceId]`                        | `(app)/sites/[workspaceId]/page.tsx`                               | **Home tab** (the dashboard)                                                                  |
| `/sites/[workspaceId]/edit`                   | `edit/{page.tsx,page-editor.tsx,actions.ts}`                       | page editor                                                                                   |
| `/sites/[workspaceId]/publish`                | `publish/{page,outcome,actions}.ts(x)`                             | checks, buy, publish, the live link to share (Page tab)                                       |
| `/sites/[workspaceId]/settings`               | `settings/page.tsx`                                                | **Settings tab**: every setting, one row each, More closed                                    |
| `/sites/[workspaceId]/stats`                  | `stats/{page,stats-view,views-chart}.tsx`                          | **Stats tab** (#461): views, sources, link clicks, CSV                                        |
| `/sites/[workspaceId]/view`                   | `view/{page,view-frame}.tsx`, `lib/page-view.ts`                   | **Preview screen**: draft, live, earlier versions, sizes, go back                             |
| `/sites/[workspaceId]/sales`                  | `sales/page.tsx`, `lib/selling/sales.ts`                           | **Sales tab** (#438): each sale and its buyer, owner and admins only                          |
| `/sites/[workspaceId]/selling`                | `selling/{page,actions,load,seller-screens}.ts(x)`                 | **Start selling** (#187): the six-step checklist, owner agrees                                |
| `…/selling/courses`, `…/courses/[courseId]/…` | `selling/courses/…`, `lib/courses/builder/…`                       | **Courses** (only with `COURSES=on`): list, New course, outline, details, schedule, finishing |
| `/sites/[workspaceId]/policies`               | `policies/{page,policy-cards,policy-actions}.tsx`                  | redirects to Settings `?open=policies`; cards and action live here                            |
| `…/policies/new`, `…/policies/[policyId]`     | `policies/{new,[policyId]}/…`, `policies/policy-actions.ts`        | `new` redirects to Settings; a written policy's editor and versions                           |
| `/agents`                                     | `(app)/(main)/agents/{page,agent-settings,actions}.tsx`            | AI agents: Ask or Allow per group, what agents asked for (`agentsOn`)                         |
| `/staff`, `/staff/reports/[id]`               | `(app)/(main)/staff/…`                                             | moderation (staff only)                                                                       |
| `/staff/stats`                                | `(app)/(main)/staff/stats/{page,actions}.ts(x)`                    | growth view across pages, re-sum a day (staff only, #464)                                     |
| `/sites/[workspaceId]/tools`                  | `tools/{page,tool-cards,actions}.ts(x)`, `lib/page-tools.ts`       | chat, visit counters and ad pixels by ID; opened from Settings                                |
| `/staff/tools`                                | `(app)/(main)/staff/tools/{page,actions}.ts(x)`                    | stop a tool everywhere or one page's tools (staff only)                                       |
| `/staff/leads`, `/staff/leads/[id]`, `/new`   | `(app)/(main)/staff/leads/…`, `lib/lead-store.ts`                  | lead dashboard (staff only, plan phase 1)                                                     |
| `/report/[handle]`                            | `report/[handle]/…`                                                | public report form, no sign-in                                                                |
| `/draft/[token]`, `/preview`                  |                                                                    | private draft, sample page                                                                    |
| `/help`, `/help/[guide]`                      | `help/{layout,page}.tsx`, `help/[guide]/…`                         | public help guides from `docs/help/`, with search                                             |

## "As many pages as your account allows" (Make a page)

The app has no page cap of its own. `/new`, claim, staff showcases and the
agents' `create_site` all call Buildbase's `workspace.create`, and a 402 or
403 from it shows that one message. 402 `PLAN_LIMIT_REACHED` is a plan
ceiling (the plan new workspaces start on, or the org's own Buildbase
plan); 403 means creation is off for the org. Raising Max workspaces or Max
workspaces per user in the console doesn't lift a plan ceiling. Each of the
four logs which it was with `logWorkspaceRefusal`
(`src/lib/workspace-refusal.ts`): read the Worker's logs for "Buildbase
refused to make a workspace". Agent files import it with a relative path
(`../workspace-refusal.ts`), because `node --test` can't resolve `@/lib`.

## Starting from an example (#171) and applying one (#580)

**Owner's decision (#580): an example is applied whole, and the creator is
asked how.** Empty sections draw almost nothing, so the old "sections and
design, nothing made up" start (`exampleStarter`) looked as if nothing
happened. Now `src/lib/example-start.ts` gives `exampleCopy(example, name?)`:
the example's own props, sample words, links and lists included, pictures
from `SAMPLE_PICTURES_ORIGIN` (always `https://levuche.com`: dev.levuche.com
is behind team sign-in, so creator page visitors couldn't load them), the
header named after the page, and only `verified` dropped (a claim). A copy
also takes `exampleTheme` and the `column` frame, as levuche.com draws
examples (`SitePage`, one column). `exampleLook(example, current)` is the
look only: the example's theme through `readDesign`, keeping the page's
`language`, uploaded `fonts` and `customCss`.

`/new?example=<category>/<slug>` (levuche.com's "Make a page like this")
shows `ExampleChoice` (name, theme colours, its sections, "Start blank
instead") and sends `example` in a hidden field, plus a **Start with**
radio `start` (`copy`, the default, or `look`; `exampleStartFrom`), which
works with no script. `siteStart(name, example, layout, how)` gives the
copy (blocks, theme, `frame: 'column'`, which `createSite` sets with
`setFrame`) or, for `look`, `starterBlocks(name, layout)` and the theme.
Keep @levuche/ui out of `starter.ts`: `db.test.ts` imports it without the
ui loader. The form sends the Buildbase event `start_from_example` with
only the category. With an example the form leaves out the layouts.
Tests: `example-start.test.ts` and four in `e2e/editor.spec.ts`.

**A page of tiles (#536).** An example with a `grid` (ui 0.19.0, layout
`tiles`) is copied arranged: `exampleFrame` gives the usual `beside` frame
in place of `column`, `exampleCopyTheme` turns even rows on, and once the
sections exist `exampleArrangement(example, blocks)` gives each screen's
arrangement (the grid's places handed to the new sections in order, through
`fitLayout`), saved with `store.saveLayout` by `createSite` and by
`applyExample` on `replace`. `look` and `add` take neither.

**The examples live in `@levuche/ui`, not here and not on levuche.com.**
The app finds one with `exampleBySlug`, so an example levuche.com shows but
ui doesn't have opens an ordinary new page with no word of warning (this
happened with the first 20 tile examples). A new or changed example is
done in ui first, released, then bumped here and on levuche.com; the
shared skill `levuche-new-section` has the steps under "Example pages".

`/new?like=<handle>` (#8, a live page's "Get your own page" badge): signed
out, a rewrite in `next.config.ts` (query `like`, no session cookie) shows
the public `src/app/like/[handle]` screen instead of sign-in: "Inspired by
@handle", "Make a page like <name>'s", a name field and **Start with this
look** / **Start fresh instead** (`inspired-start.tsx`, `auth.signIn` to
`newPageAddress(...)`), and `InspiredPreview` (the live home page on a
phone, scaled, inert; showcase's left-out and selling sections dropped).
Signed in, `/like/<handle>` redirects to `/new`. On `/new`, `InspiredChoice`
and a **Look** radio `inspiredStart` (`look` default, or `fresh` from
`look=fresh`); `createSite` applies `inspiredLook` (`inspired-look.ts`:
the theme without `language`, uploaded `fonts`, `customCss` or photo
backgrounds) and `setInspiredBy` either way. Only a live page's published
version is read (`inspiredSource`). Keep `inspired.ts` free of
@levuche/ui so `inspired.test.ts` and `db.test.ts` run in node. Settings >
Footer shows `inspiredCount` (`data-badge-inspired`). Tests:
`e2e/inspired.spec.ts`. Trap: Buildbase's SDK keeps a signed-out
visit's address as `saas-auth-intent` (local storage) and goes back to it
once a session appears, so a test that was signed out on one address and
then signs in by cookie lands there again; the screen's button calls
`auth.signIn(target)`, which replaces it.

Picking one (#172): with no `?example=`, `/new` shows `ExamplePicker`
under the form (a blank start stays first and needs no tap): a search over
every example and a menu of kinds with their counts (`findExamples` in
`src/lib/example-search.ts`, app#1648), six examples at a time, each a link to `?example=`
keeping `?handle=`. The overview's `ExampleIdeas` card (editors, not while
paused) shows three examples, the same for a site every time; each opens a
`Sheet` with "Use this example", which asks **How do you want to use it?**
(radios, `replace` picked first) and calls `applyExample(workspaceId, ref,
how)` (`app:site:edit`): `replace` swaps the home page's blocks for the copy
in one batch (`siteStore.replaceBlocks`, which also drops the page's saved
arrangements, since they name the old block ids), sets the look and the
column frame; `look` sets `exampleLook` only; `add` appends the copy's
sections (never a second header, never past `MAX_BLOCKS`). All draft only.
The confirm step and the done message say the sample content is made up;
#583 is the later Publish warning for it. `ExampleThumb`
(`src/components/example-thumb.tsx`) draws an
example at 390 px and scales it, inert and hidden from screen readers,
only once it nears the screen; pictures come from `examplesOrigin`
(`src/lib/site.ts`: levuche.com for production, dev.levuche.com otherwise).
It draws the example's own links and buttons, so never put it inside a
link or button: it sits beside one whose `after:absolute after:inset-0`
covers the card, and tests find cards with `getByRole`, which skips it.

**Heavy parts load when they're needed.** `onDemand`
(`src/components/on-demand.tsx`) draws a waiting state until a part's code
has come, draws it at once when `load()` fetched it ahead, and says so in
its own place when the download fails, so nothing typed around it is lost.
On it: the rich text editor (`RichText` in `settings/long-text.tsx`, 141 KB
zipped; an open section loads it once the browser is idle), an idea's sheet
on the overview (`idea-sheet.tsx`; `idea-cards.tsx` gets only names, picked
on the server) and `ExampleThumb`'s drawing (`example-drawing.tsx`). Import
those files only through it: `src/lib/browser-code.test.ts` walks what each
screen imports and fails on a plain import, and on browser code that
reaches `lib/files.ts` (ask `isFileId` from `lib/file-id.ts`). Not worth
splitting when measured (Dec 2026): the arrange board, Ask an AI agent, the
font picker and the Design tab, 3 to 11 KB zipped each. To see a screen's
size, run `npm run e2e:build` and add up its `entryJSFiles` in
`.next/server/app/**/page_client-reference-manifest.js`.

- `src/app/layout.tsx`: ThemeProvider (`data-lv`), BuildbaseProvider,
  `@buildbase/sdk/css` then `globals.css`; body `bg-lv-canvas text-lv-text`.
- The logo everywhere (headers, `PageShell`, `/like`, levuche.page's own
  screens) is `components/levuche-logo.tsx`, never the word typed alone
  (`levuche-brand`).
- Loading: from 300 ms after a link with `<LinkPending />` is pressed, the
  shell shows a grey outline (`components/screen-area.tsx`,
  `[data-screen-loading]`) in place of the old screen, until the new one is
  ready; `src/lib/opening.ts` carries it from the link to the shell. Don't
  add a `loading.tsx` or a `<Suspense>` around a whole screen for this: it
  also cuts the first screen of a visit in two parts, React drew that one
  twice for a moment and lost a press made in it, and a `notFound()` or
  `redirect()` below it is no longer a real 404 or 307. A new link to a
  screen that takes a while gets a `<LinkPending />` inside.
- The app shell (app#839, `components/app-shell/`): `(app)/layout.tsx`
  holds the help panel only; `(app)/(main)/layout.tsx` (Your pages, Make
  a page, AI agents, Affiliate program, the team's screens) and
  `(app)/sites/[workspaceId]/layout.tsx` (a page's screens) each wrap the
  screen in `AppShell`. From 1024 px a 232 px side menu (logo,
  `SiteSwitcher` drawn as the page pill with the page's state in dev's
  words, the page's places in `nav "Your page"`, the team's for staff in
  `nav "Team"`, then Your pages, AI agents, Affiliate program and Help in
  `nav "Levuche"`, and `AccountMenu` at the foot); 768 to 1023 px a 56 px
  rail that opens over the screen (`[data-side-menu][data-open]`; the
  words fold away with `[data-rail-hide]`, CSS in `globals.css`); under
  768 px a tab bar (Home, Page, Stats, Answers, More; More opens the rest
  as a sheet, `[data-more-sheet]`). The 52 px top bar holds the screen's
  name (`[data-screen-title]`, from `lib/shell-places.ts`), the fixed
  save slot, the role chip and Publish (a link to the publish screen,
  with an amber dot while changes aren't live; hidden on the editor and
  the publish screen, which have their own). `SyncSiteWorkspace` keeps
  Buildbase's workspace on the open page, once, though the pill is drawn
  twice. The shell draws in `font-app` (Inter) and leaves the body font
  alone, so creator previews inherit what they did. Screens keep their
  own `<main>` and `h1` until their own redesign step.
- Simple pages (sign in, errors, 404): `PageShell`, centred `max-w-form`.
- The app has a web app manifest (#695), so a phone can add it to its
  home screen: `public/site.webmanifest` and the four `icon-*.png` beside
  it are copies of `Levuche/design` `brand/favicon/` (copy again when the
  brand's change, never redraw), linked by `metadata.manifest` in
  `src/app/layout.tsx`. `web-manifest.test.ts` checks every listed icon is
  there at its size; `e2e/app.spec.ts` reads it signed out. No service
  worker: the app doesn't work offline and says nothing that suggests it.
- The sign-in screen's line under its heading is `SIGN_IN_LEAD` in
  `src/lib/sign-in-words.ts` (#691): building is free and paying comes at
  publish. It names no price, since a page's price is set in Buildbase.
  The home page as Markdown (`agent-discovery.ts`) writes the same words
  out, because `next.config.ts` loads that file and it imports nothing of
  the app's; `agent-discovery.test.ts` fails if the two differ.
- The sign-in screen's button (`sign-in.tsx`) is **never off** while the
  browser asks Buildbase about a session (#690: it sat dead for seconds):
  a press then is kept (`pending` ref) and signing in starts once the
  answer is "no session"; it is off and reads "Signing in…" only once
  signing in has started or a press is kept. Both words sit in one grid
  cell (the longer one invisible), so the button keeps one width. The
  screen says how sign-in works (`[data-sign-in-how]`: a one-time code or
  link by email, no password; which of the two Buildbase sends is the email
  method's setting in its console, "Either" on dev and live since 30 Dec
  2026), and its logo is a
  link to levuche.com (`PageShell logoHref`, `LevucheLogoLink`, #693); the
  other simple pages keep the logo with no link. Anything that waits on sign-in or loaded
  data holds its final size meanwhile (`levuche-design-system`, Components).
  The header is a fixed `h-14`, so the switcher's label settling never
  moves the rest.
- **Never reload over a sign-in's way back** (22 Dec 2026): Buildbase
  returns everyone to `/`, then its SDK goes on to the address signing in
  started from. `sign-in.tsx` reloaded at the same moment and won, so a
  visitor from an example landed on an empty Make a page. The screen now
  keeps the address itself (`src/lib/sign-in-return.ts`, this tab, one
  hour, used once) and goes there. Anything else that calls the SDK's
  `signIn(path)` calls `keepSignInReturn(path)` first. Tests: auth.spec
  "signing in goes back to the page it started from", showcase.spec "a
  first-time visitor to an example starts a copy of it as a guest".
- **The cookie banner is fixed over the bottom of every screen** until it's
  answered, so nothing people need first may sit only there. On an example
  (`showcase-view.tsx`) the badge and its buttons stack above it
  (`ConsentBanner fixed={false}`). To see it in a test, answer Buildbase's
  `/tracking` with a consent manifest, as showcase.spec does.
- Guests (#1108, docs/AUTH.md Guests): a session may be a guest that came
  through Buildbase's Continue as guest. The shell shows the guest banner
  and Save my page in place of Sign out (`guest-banner.tsx`,
  `account-menu.tsx`); a new screen that names the person uses
  `shownName`/`shownEmail`, and a new way to buy keeps the email step
  first. The creator guide is docs/help/guest.md. Selling waits for the
  email too (#1275): `siteAction('sell' | 'connectPayouts', …)` refuses a
  guest with `GUEST_WORDS.selling` (`emailFirst` in `src/lib/guest.ts`), and
  the sale-card route asks the same. A `sell` action that only reads passes
  `guest: 'may'`; a selling form takes `saveFirst` (`savePageHref`) and
  turns its fields off. A new action that waits for an email is one line in
  `EMAIL_FIRST`.
- On a phone (below `sm`) the account button is a person mark (`UserIcon`)
  with the name kept for screen readers (`max-sm:sr-only`), and the
  header's right side is `shrink-0`: a name beside the switcher overlapped
  it (#516). `e2e/sites.spec.ts` "the top bar fits" checks no two header
  controls overlap, on every project.
- The page switcher (`site-switcher.tsx`) draws its own slot
  (`[data-site-switcher]`, the classes the shell used to put round it) and
  **keeps its room but stays out of sight** (`[data-switcher-held]`,
  `[&>*]:invisible`, so it can't be pressed, tabbed to or read out) until
  there is a page to switch to: before the list loads only an open page
  says so, after it the list does. It used to show "Your pages" for a
  moment and then go, and the side menu moved up (#688). Don't return
  null there again. On a page it names that page from the server at once
  (`openPageName`), and Buildbase's name takes over when its list has one. Tests run in parallel and in any order, so a
  test that needs the switcher makes its own creator and page
  (`newCreator()`, then `/new`), never counting on `e2e-staff` having one
  from another test (the side-menu fold test failed this way in Dec 2026).
- Times creators read (Home's live version, Versions, Answers, the sites
  list) go through `<LocalTime iso>` (`src/components/local-time.tsx`,
  #520): the server draws UTC marked "UTC", the browser swaps in its own
  zone (useSyncExternalStore, so no hydration warning). Staff screens and
  stats days stay UTC on purpose. Test with `time[data-local-time]`.
- A written policy can't be published while a starting hint line
  (`STARTING_TEXT`) is still in its text (#517): `hintsLeft(body)` in
  `src/lib/policies.ts` names the headings, `savePolicy` saves and answers
  the body error "Still to write: …", and `publish_policy` refuses the
  agent too. Tests that publish a policy fill the text first.

## The app in another language (`src/lib/app-words`)

People who come from a home page in their own language (`&lang=hi`, `gu`,
`mr`, `bn` or `ta` on `/new?quick=1&made=1`) get the first steps in it: the start
screen, the editor with the settings of a kept page's sections, the email
step, and Publish with its Buy card. Everyone else sees English as before, and
no switch. Other screens, help, emails and Buildbase's payment page are still
in English.

- The English words are the key: `say('Saved')`, with `{name}` for a part.
  In a client component take `say` from `useSay()`, on the server from
  `sayHere()`. A word with no translation shows in English, never blank.
- Say a whole sentence, with a `Sentence` slot for a link inside it, never
  pieces joined in code: the order of words differs.
- A setting's name and choices come from its field as data (`sayFields`).
  Only what people read changes, never the value that is saved.
- `app-words.test.ts` reads the code and fails when a language lacks a word
  that these screens show, so new words here need every language in the same
  pull request. `LIST_WORDS=1` prints them all.
- **To add a language:** a row in `APP_LANGUAGES`, its start words in
  `start.ts`, a pack beside `hi.ts` and a row in `here.ts`, then a row in the
  test in `e2e/showcase.spec.ts`. Someone who speaks it reads the words before
  ads lead there.
- The choice is kept in the cookie `lv-app-language`, on that device only.
  The switch (`language-switch.tsx`) is in the guest banner and the account
  menu.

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
- A `<fieldset>` is as wide as its widest line unless it has `min-w-0`
  (browsers give it `min-width: min-content`), so `truncate` inside it
  never cuts: a long quote ran the settings list past its panel and hid
  the item's arrow (#293). Give every fieldset in a flex or narrow column
  `min-w-0`.
- Fields: `border-lv-line-strong` (3:1), never `border-lv-line`, which is
  for cards and dividers. Kit sets the focus ring; don't add one.
- Card: `bg-lv-surface border-lv-line rounded-card p-card flex flex-col gap-3
border-2`. Inner boxes and fields `rounded-tile`.
- Status badge: `inline-flex items-center gap-1.5 rounded-full px-3 py-1
text-small font-bold`; live `bg-lv-success-soft text-lv-success`, draft
  changes `bg-lv-accent-soft text-lv-on-accent-soft`; `data-status`.
- Buttons: `buttonClasses('primary'|'outline'|'quiet'|'danger')` from
  `src/lib/button.ts` on `<button>` or `<Link>`. One primary action per
  area.
- Icon-only controls: `IconButton` / `IconLink`
  (`src/components/icon-button.tsx`) with `label` (screen reader) and
  optional short `tip` (tooltip on hover and focus). Icons from
  `src/components/app-icons.tsx` (24 px box, 2 px stroke).
- **Tooltips come only from `Tip`** (`src/components/app-ui/tooltip.tsx`,
  app#929, owner 12 Dec 2026: "create wrapper for tooltip … so design and
  hover effect stay on one component only"). Wrap one control:
  `<Tip>…</Tip>` uses its `aria-label`, or pass `label`, `side`, `keys`
  (a shortcut shown beside the words) and `whenWordsHidden` (show only
  while its `data-rail-hide` or `data-tip-words` part is hidden or cut
  short). `TipLayer` in the root layout draws the one bubble: 400 ms on
  hover, at once on keyboard focus, gone on press or Escape, kept on
  screen. Every control whose name isn't fully shown gets one, and a
  disabled control can say why. A labelled button doesn't repeat its
  label. Controls show the pointer (globals.css, not on creators' pages).
  ESLint refuses a raw `data-tip*` or a `title` on a button, link or
  summary, and `expectNoA11yViolations` (`e2e/a11y.ts`) fails on a
  control with no visible words and no Tip, or a Tip without the pointer.
- The side menu folds with the button beside the logo or the `[` key
  (from 1024 px); folded, each place names itself in a tooltip.
- Group actions and settings into cards, never a column of loose pills.
- **Lists use the one shared table** (owner, 8 Dec 2026: "multiple
  sessions are going to add custom tables, make sure they align"). Any
  list a person searches, filters or pages through (staff screens,
  answers, orders, claims) is built from `src/components/data-table`, never
  a table, pager or filter bar of its own. See "Tables, search, filters and
  pages" below. Cards instead of rows are fine where rows don't fit (each
  form answer asks different questions), but the search box, filter links
  and pager are still the shared ones.
- Every section has a heading (`aria-labelledby`); outcome lines are
  `role="status"`; toggles use `aria-pressed`.
- **Buildbase's own dialogs** (Switch workspace, Account and its tabs,
  Members, Plan & Billing, the cookie banner) are themed, not rebuilt: the
  `.saas-os-ui` block at the end of `src/app/globals.css` sets the SDK's
  variables (docs.buildbase.app/pre-built-ui/theming) to the `--lv-*`
  tokens as HSL triplets, light and under `[data-lv='dark']` (the SDK's
  own dark mode wants a `.dark` class we don't use, so the dark column is
  set in full). `--radius` 0.875rem gives 14 px boxes and 12 px fields;
  the font is `var(--font-sans)`. A token changed in kit changes its
  line there by hand. `e2e/sdk-theme.spec.ts` checks the Account dialog's
  colours and contrast in both modes.
- **The SDK is Tailwind 3 inside a Tailwind 4 app**, and both answer the
  same class names. Where they use different properties for one class
  (Tailwind 4's `translate`, `rotate`, `scale` against Tailwind 3's
  `transform`), an SDK element gets both: the search icon in Switch
  workspace was moved up twice. `globals.css` turns the three off inside
  `.saas-os-ui` with `:where()`. If something in a Buildbase dialog sits
  oddly, compare its computed style for a property the SDK's stylesheet
  never sets before blaming the SDK.
- **Nine numbered fixes** under the theme in `globals.css` patch the
  dialogs' own layout (members row, add-ons gap and line breaks, agents
  header, one dialog height, the switcher row at 320 px). Fix 9 (app#817)
  hides selling parts Levuche doesn't offer: co-seller invitations and an
  item's co-sellers (`data-testid` `bb-co-seller-invitations`,
  `bb-item-co-sellers`) and the 6th and 7th Your sales tiles (running
  subscriptions, monthly recurring). Drop each part when Levuche offers it
  (memberships, #346). Buildbase's own words that say "This app" are
  replaced in `ui.messages` in `buildbase-provider.tsx` (`selling.tax`).
  Two things stay Buildbase's: its Orders and refunds list
  (`SellerSales`) lists open checkouts too, with no prop to filter them
  (app#819), and formats dates in plain `en` (US order) whatever locale is
  asked for (app#818). They hang on
  SDK 1.9's class names: after any `@buildbase/sdk` bump open every
  settings tab, Switch workspace and Add-ons, on a phone and a computer,
  light and dark, and drop a rule Buildbase has fixed. The stand-in
  Buildbase answers few of those tabs ("Not in the test server"), so
  look on the dev app signed in, where the data is real.
- **"Powered by BuildBase" is Buildbase's, not ours** (SDK 1.24.0, 25 Dec
  2026): a small link at the foot of the Account dialog's menu (the menu
  page on a phone) and under the plans in the plan picker. Buildbase shows
  it unless **Hide BuildBase badge** is on in its console (Users >
  Branding > Advanced) and the plan grants white-label; one switch covers
  it and the sign-in page's badge, and it is off for Levuche in both
  environments. No prop, `ui` key, message or rule in `globals.css` hides
  it: the SDK puts it back, or pins a copy over the dialog's corner, so
  don't try. It takes the `.saas-os-ui` theme's `--muted`, `--border`
  and `--foreground`. Its link names the host, the open screen and the
  organization (with the environment's key after it, off production) in
  UTM fields. It is drawn in a closed shadow root, where
  locators can't look: `e2e/sdk-theme.spec.ts` reads the plain link the
  SDK keeps under it, its size, and the browser's accessibility tree.

## The Team places (staff only, in the app shell)

For the Levuche team only (`isStaff`, src/lib/staff.ts), the app shell's
menu has a **Team** group (`TEAM_PLACES` in `src/lib/shell-places.ts`):
Leads, Showcases, Reports and pauses (with the open report count) and
Growth. Add any new `/staff/*` screen there, so nobody has to type the
address. On a phone it's under More. e2e finds it with
`[data-team-places]`, after `openMore(page)` from `e2e/shell.ts`.

Every action on `/staff/showcases` (Make it a showcase, Make a new link,
Make permanent, Stop being permanent, Make ordinary, Delete old workspace)
goes through `ConfirmAction` (`(app)/(main)/staff/showcases/confirm-action.tsx`,
owner, 9 Dec 2026): a sheet says what happens, and its button appears only
once the page's address (handle) is typed exactly. The server action checks
the typed `confirm` field again (`confirmed` in actions.ts) and answers
`not-confirmed` otherwise. The sheet sits beside its form, never inside it
(the sheet's Close is a form, and forms can't nest): its fields join with
`form=`. Use it for any new staff action that changes a page. e2e presses
one with `confirmWith` (e2e/showcase.spec.ts).

Make it a showcase makes the page too when no page has that address
(owner, 9 Dec 2026). A staff action that refuses must say why where the
person is looking: redirect with what was typed (`handle`, `account`) and
show the reason in the form (`role="alert"`, `[data-make-refused]`). The
line at the top of the screen alone was missed ("it does nothing").

## Shared controls (`src/components/app-ui`, app#840)

Build app screens from these, not one-off classes: `Button` and
`ButtonLink` (primary, secondary, ghost, danger, danger-fill; sm 28, md 32,
lg 40, 44 on touch; `loading` keeps the width, `useDone` flashes "Copied"),
`TextField`, `TextArea`, `SelectField` (label always shown, hint or an
error with an icon under it, `optional`, `prefix`, `checking`, `valid`,
`count`), `Checkbox`, `Radio`, `Switch`, `SegmentedControl`, `Tabs` and
`TabPanel` (arrow keys), `Card`, `CardHeader`, `Metric`, `ListRow`,
`Avatar`, `StatusChip` (only Live has a dot), `CountBadge` (99+),
`FilterChip`, `Banner` (one per screen), `EmptyState` (first use, no
results, error, no access), `Skeleton` with `useSkeleton` (after 300 ms,
at least 400 ms), `Spinner`, `Progress`, `IconButton` with its `Tip`,
and `Menu` (arrow keys, a letter jumps, Escape gives focus back,
destructive items last). The decisions behind them are in
`src/lib/app-ui.ts` with tests; `buttonClasses` (`src/lib/button.ts`)
draws every older button with the same looks (outline is secondary,
quiet is ghost). The test build shows every state at `/controls`
(`CONTROLS_GALLERY=1`, `e2e/controls.spec.ts`); elsewhere that address
doesn't exist. Creator pages never use these: they keep `@levuche/ui`.

Font picker (ui#464): `FontPicker` (`src/components/font-picker.tsx`) is a
button that shows the current font in its own letters and opens a side
sheet. The Fonts tab searches (accents and case ignored), filters by kind
(sans, serif, display, handwriting, mono) and by letters (Latin,
Devanagari, Gujarati, Bengali, Tamil, Arabic or Japanese, app#1153),
previews the creator's own words (or that script's sample when their words
are in another script, `previewWords`), and lists the page's own
fonts, then the free catalogue, then device fonts, as native radios. A
catalogue choice is stored as `g:<id>`; at 20 catalogue families on the
page the others can't be picked. The Pairs tab (only with `onPair`) sets
heading and text together. Catalogue `@font-face` rules load only while
the sheet is open, and rows off screen don't load their font. Done sits in the side `Sheet`'s `foot`, a bar under the scrolling
list, so it's always in view and never covers a font. The logic is
in `src/lib/font-picker.ts` with tests; every state is in the Fonts part of
`/controls`.
Page language (ui#471): a native `<select>` at the top of the Fonts group
(`font-fields.tsx`, `data-page-language`) offers `PAGE_LANGUAGE_CHOICES`
(design.ts) and saves through `withLanguage`, which drops English, empty or
an invalid tag (`isLanguageTag`) so a page starts with no `language`. A tag
not in the list still shows as its own option.
Script warnings and right to left (ui#471): `pageFontWarnings` (style-checks.ts)
puts a "Check:" line under a page font (headings, words set apart, words)
whose free font lacks the page language's letters, and opens the Fonts
group. Plain text fields and long text type with `dir="auto"` (links,
addresses and numbers don't), the rich text editor sets Tiptap's
`textDirection: 'auto'`, and the live page's `<html>` gets `dir="rtl"`
from `pageDirection` for a right-to-left language.
The rich text editor calls Tiptap's `setEditable(…, false)`: without the
`false` Tiptap fires `onUpdate`, and only opening a section saved it and
marked the draft changed.

Dialogs and toasts (app#841): `Dialog` is `Sheet`, 420 px in the middle
(`wide` for 560), a bottom sheet on a phone; `side` is the 400 px sheet.
Buttons go in `DialogActions`: the safe one first (left, or under on a
phone), the one that does it last, named for what it does. `ConfirmDialog`
starts on its safe button; `danger` makes the other `danger-fill`. A
`<dialog>` inside a form can't hold Sheet's Close form, so it uses
`dialogClasses()` and `dialogTitle` (the policy publish dialog; it keeps
its main button first in the DOM so Enter in the note still does it, and
reverses the row). Toasts: `useToast().show(words, { tone, action })`
from the `ToastProvider` in `(app)/layout.tsx`, one polite live region
(`[data-toasts]`, `[data-toast=ok|err|info]`): success goes after 4 s
(held while pointed at or focused), an error stays with Retry, three at
most, above the tab bar on a phone (`--shell-tabbar-h`, set on `:root`
in globals.css while a tab bar is there). Rules in `src/lib/toasts.ts`.
Opening is 240 ms on `ease-app-drawer`, closing 180 ms; reduced motion
keeps the fade and drops the movement.

A toast says what happened, not only "Saved" (app#1040): the product
sheet reads the change from the product's status before and after
(`productChange` in `src/lib/selling/product-toast.ts`, in the status
column's own words), and adds the one step left as `detail` ("On sale"
with no section showing it says where to pick it). Put on sale in the
editor toasts "Goes on sale when you publish". A failure line always ends
in a next step: the reason that came back, else what to do (a refund's
"Try again in a moment."). What Buildbase's own form parts draw (file
uploads, releases, invoice details) has no hook for an app toast yet.

Help on the selling screens (app#1040): every Selling screen has a Help
button in its header (`SellingFrame` in `selling/screen.tsx`, and Start
selling's own header) that opens the Selling guide, `docs/help/selling.md`,
at that screen's part. `GuideLink` takes a `place` (a heading's id in the
guide) and `openHelp(guide, from, place)` opens the panel there; the list
of places is `SELLING_HELP` in `src/lib/selling/help-places.ts`, and its
test fails when a heading in the guide is renamed without it. A product's
and an order's sheet have Help beside Close (`help` on `Sheet` and
`FormSheet`; places in `PRODUCT_HELP`, by kind, and `ORDER_HELP`). A
`GuideLink` inside any open `<dialog>` opens the panel with `showModal()`
over that dialog (`data-over-sheet`), at every width. A FormSheet marks
every other child of `<body>` inert, and the panel is one of them; a modal
dialog with `inert` on itself is dead, so `liftInert` takes it off while the
panel is open and puts it back on close.
A FormSheet leaves Escape alone while any modal dialog is open.
Escape closes the guide alone, and a guide's link to a screen opens a new
tab, since the sheet may hold unsaved words. Tax at
checkout opens `selling-tax`. The guide says only what the app's own words
say (`selling-copy.ts`): no fee or price number, no payout date, and none
of the words selling copy bans; the same test checks that. A new guide
also joins `GUIDES` in `e2e/help.spec.ts`, in the Help screen's order.
A new guide is also published outside the app the moment it merges: the
deploy copies it into Buildbase Docs as a published doc (dev on a merge
into `dev`, production on the release to `main` when production's copy is
set to write; see "On levuche.com too" below). So its words are public
with the release, read on a screen or not. Say so in the pull request, and
never write that levuche.com's docs have no page for it: `guides/selling`
was created in the dev docs by the merge of app#1360, whose description
said the opposite (Dec 2026). Production's copy does write: the release
of 22 Dec 2026 published `guides/selling` there. A later change to a guide
follows on the next deploy, since the fix of 23 Dec 2026 (see "On
levuche.com too"): until then no guide had ever been updated after it was
first made.

States (app#842): a whole screen that can't show (not found, no longer on
the team, an error) is `ScreenState` inside the shell, so the menu still
leads everywhere; `error.tsx` under `(main)` and `sites/[workspaceId]` is
`AppError`, with one Try again and the code to mention. The root
not-found and error pages, outside the shell, use `EmptyState` in
`PageShell`. `SaveStatus` says Saved, Saving… or Couldn’t save in a slot
of fixed width; `SaveSlot` puts it in the top bar's `[data-save-slot]`
from 768 px. `OfflineBanner` sits at the top of every shell screen while
the browser is offline, and promises nothing the app doesn't do. Keep the
existing words of each state.

Tables (app#843): `src/components/data-table` on the app scale: 14 px
cells of 8 by 12 px, hairline rows, no stripes. Put a table with its
search, filter chips and actions in `TableFrame` (`toolbar`), and the
pager in its `footer`. Mark number cells and heads `numeric`; write dates
with `tableWhen` ("Today, 14:02", "Mon, 9:40", "3 Dec"). A wide table
scrolls inside its box; with `stack`, give every cell a `label` and a
phone shows rows as cards. Loading is `TableLoading` under the header,
empty or failed is `TableEmpty` with a `title`, and selected rows get
`TableBulkBar`. Search waits 200 ms after typing and still works without a
script. Keep each screen's own page size and pager words.

Dates and times (app#993): `Calendar` (one day, or `mode="range"`; `min`,
`max`, `isDisabled` returning a reason that shows as a Tip and in the
day's name, `marks` for a dot with words, `loading`, `months={2}`, `size`
sm), `DateField`, `DateRangeField` (ready-made ranges apply at once; two
picked days need Apply; Cancel or Escape leaves it), `TimeField` (a
combobox with a list every `step` minutes, 24 hour unless `hour12`) and
`DateTimeField` (day and time under one legend, naming the time zone). The
rules are in `src/lib/app-dates.ts` with tests: dates read "7 Dec 2026",
weeks start on Monday, typed dates take "7 dec", "7/12/2026", ISO,
today, tomorrow; times take "9", "930", "9:30 pm", noon. Each field posts
what the browser's own would (YYYY-MM-DD, HH:mm, YYYY-MM-DDTHH:mm) under
its `name` (`fromName`/`toName` for a range), and draws the browser's own
field until the page's script runs, so a form works without a script and
its server action doesn't change. Calendars open in a `popover` placed
like `Menu`; day buttons are 36 px (44 on touch), arrows, Home/End and
PageUp/PageDown move, Shift with PageUp/PageDown moves a year. Pass a
fixed `today` in tests and pictures. In use on Answers (Sent between),
Growth (Sum a day again) and Leads (Look again on). The section
settings' `DateTimeControl` still uses the browser's own field, inside its
FieldRow. Every state is in the Dates part of `/controls`
(`e2e/date-controls.spec.ts`).

## Tables, search, filters and pages (`src/components/data-table`)

One table for every list in the app, first used by `/staff/showcases`.
The app has no shadcn (only levuche.com does), so the parts have shadcn's
Table names and nesting but use `--lv` tokens. All are server components
and work without a script.

- Parts: `Table` (a scrolling region with `label`, so a wide table scrolls
  sideways on a phone, not the page), `TableCaption` (screen readers),
  `TableHeader`, `TableBody`, `TableRow`, `TableHead` (`scope="col"`),
  `TableCell`, `TableEmpty` (the "nothing matches" row).
- A row that opens something (a product, an order) is `OpenRow`
  (`open-row.tsx`, a client part, so only in a client table, and imported
  from its own file: the folder's `index.ts` stays server-only parts) in
  place of `TableRow`, with `onOpen` (app#1065): a press anywhere in the row opens
  it, but for the row's own controls (links, buttons, inputs, anything
  marked `data-row-own`) and the end of a text selection, so an email or
  an order number can still be copied. The rule is `clickOpensRow` in
  `src/lib/row-open.ts`, with its unit test. Keep the first cell a real
  button that opens it too: that is the keyboard's and a screen reader's
  way in, so the row takes no `tabindex` and no role. Rows carry
  `data-row-opens`.
- Controls: `TableSearch` (a GET form, `role="search"`), `TableFilters`
  (links with counts, the chosen one `aria-current`, `data-filter`),
  `TablePagination` ("Showing 21–40 of 45 …", Previous and Next links).
- Choices that grow (a page's forms, categories) are never a row of chips
  (owner, 26 Dec 2026, app#1648): `FilterList` lists them one to a line
  with counts, the first eight and Show all, with a find box past eight.
  Where there's no column for it, a menu (`SelectField`) beside a search.
  `TableFilters`' chips are for a short fixed set, like a status.
- State lives in the address: `?q=&state=&page=`. Read it on the server
  with `readTableQuery(searchParams)` from `src/lib/table.ts`, then
  `matchesSearch(q, texts)`, filter by `state`, and `pageOf(rows, page,
per)`. `tableHref(base, query, changes)` builds every link. Any other
  parameter a screen has (a section, a date range, a time zone) is kept in
  `query.rest` and carried by every link and the search form; `done` is
  dropped. A screen can also pass its own `href` builder.
- Status pills in a row: small rounded-full with `bg-lv-success-soft
text-lv-success` (good), `bg-lv-accent-soft text-lv-on-accent-soft`
  (in progress), `bg-lv-surface-2 text-lv-text-2` (quiet) or
  `bg-lv-danger/10 text-lv-danger` (needs action). Put the row's state on
  `data-state` for tests.
- Publish on a showcase (`site.showcaseFor`) returns early with a note
  and a link to Showcases: no buy step, no Publish button. Before, the
  buy step showed first and team members were asked to pay (Dec 2026).
  The editor's Publish sheet does the same (`publishing.showcase`), as
  its "Buy your page" asked again after the screen was fixed. Any new
  buy prompt on a site screen or sheet must skip showcases too.
- **Preview** (`src/components/preview-button.tsx`) sits beside Publish in
  the editor's top bar, phones too, and "Preview your page first" sits at
  the buy step on Publish, beside its Publish form and in the editor's
  Publish sheet. It's a plain `<form method="post" target="_blank">` to
  the route `sites/[workspaceId]/preview` (same-origin, `publish` only,
  no showcase), which turns the private link on only when it's off
  (`store.openPreview`, so a shared link keeps its address) and 303s to
  it. A form, not a server action: a server action ignores `target`
  once the page's script has loaded. Never put it inside another form,
  and don't reuse `data-preview-page`: the editor's preview box has it
  (the button is `data-open-preview`).
  Its redirect leaves the app's host, so `form-action` in
  `next.config.ts` must name the preview's (`previewOrigin`): production
  enforces the policy and app-dev only reports, so a missing host shows as
  a blank tab on app.levuche.com alone. The same goes for any new form
  whose answer redirects to another host.
- A row action that can't be taken back in one press (like **Make
  ordinary**, which ends every share link) opens an "Are you sure?" Sheet
  that says what changes, with a danger button and a Keep button
  (`staff/showcases/make-ordinary.tsx`, after a misclick in Dec 2026).
- A thing the team sends again and again (a showcase's share link) stays
  on its row with Copy and its end time (`share-button.tsx`,
  `[data-share-link]`, `[data-share-ends]`, `[data-share-none]`), so
  nobody makes a new one just to send it (owner, 10 Dec 2026).
- A rarely used form above a table (like "Make a page a showcase") folds
  into a `<details>` so the table is what's in view; it opens when the list
  is empty or the form just failed.
- Tests: `src/lib/table.test.ts` for the helpers. In e2e, find a row with
  `?q=<its handle>` rather than hoping it's on page 1.

## A page's places (#25, owner's picks 30 Nov 2026; shell app#839)

Written for creators, not developers: few places, plain words, one main
button per screen.

- The app shell (`src/components/app-shell/`, app#839) draws them, from
  the layout `sites/[workspaceId]/layout.tsx`, not from each screen:
  **Home** `/sites/id`, **Page** `/sites/id/edit` (Publish and Buyers
  count as Page), **Stats**
  `/sites/id/stats` (#461), **Answers** `/sites/id/answers` (with the
  unread count), **Sales** `/sites/id/sales` (#438: only on a page that
  sells, `sellingVisible`, to the owner and admins, `seeSales`; it lists
  Buildbase's `workspaces.sales.list` live, keeps nothing and logs no
  buyer; `buy.spec.ts` checks an editor and a viewer get no Sales, sale or
  buyer), **Settings** `/sites/id/settings` (Domain and Policies count as
  Settings). Which place a screen belongs to is `sitePlace` in
  `src/lib/shell-places.ts`, with tests.
- From 1024 px they're in the 232 px side menu; from 768 px in the 56 px
  rail; on a phone Home, Page, Stats and Answers are in the tab bar and
  the rest under **More**. `<nav aria-label="Your page">`,
  `aria-current="page"` on the current one. `e2e/brand.spec.ts` checks
  every place shows whole at 360 px with nothing scrolling sideways, and
  `e2e/buy.spec.ts` Sales on a page that sells. Add a place only when a
  screen is used weekly; rarer things go in Settings. No "Back to" links.
- Levuche's own **Terms** and **Privacy** links live at the foot of the
  account menu (`[data-account-legal]`, #699), on this environment's
  website (`websiteUrl`) in a new tab. The app has no footer, so don't
  add one for them; Help, Chat with us and Service status are already in
  the menus.
- **Home says whether the page is bought** (`[data-paid]`, #699): the
  link beside the status reads `paidWords(paid)` from `billing.ts`,
  the same words as Settings' Payment row, and goes to `paymentHref`
  (Payment, open). It shows to every role (`seeBought`) and only when
  Buildbase answered (`paidKnown`): no answer isn't "Not bought yet".
  It's a text link, not a chip, so it reads as something to press.
- "Make another page" is in the account menu (`AccountMenu`), not on a
  page's screens. **AI agents** (the app's `/agents` screen, which opens
  Buildbase's Connected agents screen for disconnecting, only when
  `agentsOn`, app-agents skill) and **Help** are places in the shell's
  Levuche group. **Service status** opens the public
  status page (`STATUS_URL`, https://levuche.betteruptime.com, Better Stack) in
  a new tab; the Help page links to it too. Its checks are in
  docs/DEPLOY.md "Uptime and the status page". Link it only through
  `STATUS_URL`: it is the page's own Better Stack address, which doesn't go
  through our DNS (#1537).
- In e2e, use `e2e/shell.ts`: `pagePlace(page, 'Brand')` finds a place in
  the side menu or under More, `expectHere(page, 'Settings')` checks the
  current one, `accountButton(page)` the account. Scope a screen's own
  buttons with `getByRole('main')`.

## Courses (`/sites/[workspaceId]/selling/courses`, #389)

What each part does and why is in docs/COURSES.md, "The builder". To change
the screens, know this:

- Drawn only where `coursesOn` and `sellingVisible` say so. The owner and
  admins find it as a Store tab (`src/lib/selling/tabs.ts`); an editor or a
  viewer has no Store menu, so the shell gives them a place "Courses"
  (`src/lib/shell-places.ts`, names in every `src/lib/app-words/*.ts`).
- `screen.tsx` (`coursesScreen`, `courseScreen`) asks the role, the switch and
  the store once for every page; `CourseFrame` draws the header, the tabs and
  Help at a heading of `docs/help/courses.md` (`help` is that heading's id).
- Words only in `src/lib/courses-copy.ts`. Its test bans prices, dashes and
  words about how long access lasts.
- Server calls: a function in `lib/courses/builder/actions.ts`, its role in
  `COURSE_ACTIONS`, one line in the screen's `actions.ts`, a test of each
  answer in `builder/actions.test.ts`. All four, or a test fails.
- Never save from a component by hand. The outline goes through `useOutline`
  (`outline-queue.ts`), any other form through `useDetails`
  (`autosave.ts`). Both handle a teammate's change; `SaveNotes` shows it.
- Moving has four ways, all one `move`: the handle dragged
  (`use-row-drag.ts`), Alt and an arrow key, the row's menu, and **Move to…**
  for a phone. Each says where the row went in a live region.
- Long outlines: rows are plain and light (`content-visibility`), sections
  fold, and nothing loops over all lessons inside a row. Check with 604.
- `MenuBox` (`app-ui/menu.tsx`) is `Menu`'s list alone, opened by the caller.
- `builder/media.ts` is the one door to uploads.
- e2e: `courses-builder.spec.ts`; `COURSES=on` is in `e2e/e2e.env`.

## Stats (`/sites/[workspaceId]/stats`, #461)

Everyone on the team (membership, the "traffic stats" row in ROLES.md),
viewers included; the CSV too. Server-drawn; the only client script is
`ZoneSwitch`.

- `page.tsx` reads `?range` (7, 30, 90, 365; 30 when missing or wrong)
  and calls `siteStats` (`src/lib/page-stats-env.ts`: settings from the
  Worker env or `process.env`, the Cache API when there is one) and the
  versions for publish-day dots. 365 reads D1's `page_stats_daily`; the
  rest read Analytics Engine, falling back to D1 with `answer.history`.
- Days are the person's own (#689): `requestZone` takes `?tz=`, else
  Cloudflare's `cf.timezone`, else UTC, for the tab and Home's card. No
  cookie. `report.zone` is the zone the numbers are really in (12 months and
  the D1 fallback are UTC) and `daysIn` says so (`[data-stats-zone]`); mark
  days with `report.zone`, never `slice(0, 10)`. `ZoneSwitch`
  (`[data-stats-zone-switch]`) offers the device's zone when its clock
  differs, and `statsHref` keeps a chosen one on the range links.
- `stats-view.tsx`: range links (`[data-stats-range]`, `data-range`,
  `aria-current`), top numbers (`[data-stats-top] [data-stat=views|clicks|rate]`
  with `[data-value]`, `[data-change]` from `changeWords` in
  `stats-words.ts`: "up 25% from the 30 days before", "down 10% from…",
  "same as…", "none in the 30 days before" when the range before had
  nothing, #708),
  `ViewsChart`, ranked lists (`[data-stats-list=<id>] [data-row=<value>]`,
  ten then "Show all"), the links table (`[data-link-row=<key>]`, short
  links as `go/<name>` with a badge and their channels), own visits
  (`[data-stats-self]`), `[data-stats-explainer]`. States:
  `[data-stats-empty]` (links to Settings `?open=links#links`),
  `[data-stats-unavailable]`, `[data-stats-history]`, `[data-stats-sampled]`.
- CSV is a `data:` link (`[data-stats-csv]`, `reportCsv`), so no extra
  route or auth path. Hidden while empty.
- `views-chart.tsx` (dataviz skill): one series of bars in `bg-lv-primary`,
  4 px rounded tops, 2 px gaps, no legend (the heading names it), days up
  to 90, months for 365 (`[data-stats-chart=day|month]`, `[data-bar=<key>]`
  with `data-views`); CSS-only hover tooltip; a dot under a publish day
  (`[data-published]`); the same numbers under "Show as a table"
  (`[data-stats-table]`), which is what keyboards and screen readers use.
- Words: `src/lib/stats-words.ts` (channel, device, range names,
  `STATS_WORDS`), shared with Home and the agent tool. Help guide
  `docs/help/stats.md`.
- e2e: `e2e/stats.spec.ts` loads points made by the Worker's own
  `pointBlobs` into the stand-in SQL API (`POST /e2e/stats` on the mock,
  `down`/`up` to make a site's queries fail) and reads site ids and writes
  daily totals with `wrangler d1 execute --local --json`.

## Answers (`/sites/[workspaceId]/answers`)

What visitors send through a Form, Contact form or Newsletter sign-up, for
the owner and admins only (`app:audience:view`; others get one line).
Help guide `docs/help/answers.md` (`GuideLink guide="answers"`).

- `page.tsx` (server): totals (`[data-answers-totals] [data-total=all|new|sections]`),
  then on `lg` a 18 rem filter column beside the list (stacked on a
  phone). Search, section links and the pager are the shared table's
  (`src/components/data-table`, see "Tables, search, filters and pages"):
  `TableSearch` (`q`), `FilterList` for the sections (`state` = block
  id, "All sections" first, `data-filter`), `TablePagination` above and
  below the cards, fed the page D1 already cut (`shown` built from
  `findFormAnswers`' total). Only the days are the tab's own: a GET form
  (`[data-answer-days]`, `from`, `to`, and the browser's `tz` from
  `getTimezoneOffset`, so days are the creator's own; UTC without script)
  that keeps `q` and `state`; the shared parts carry `from`/`to`/`tz` in
  `query.rest`. Sections and days fold into a `<details>`
  (`[data-answer-more]`) on a phone. `src/lib/answers-view.ts` reads the
  address (`readAnswerQuery`, `section=` still read from older links),
  builds the shared query (`tableQueryOf`) and links (`answerQuery`, which
  is `tableHref`), and names sections (`sectionNames`: block label, then
  its title; numbered when two read the same). A section taken off the
  page keeps its name with "(removed)" (#703): `answerSections` in
  `forms.ts` reads its kind and title from the newest published version an
  answer to it came from (`form_answers.version`, `versions.snapshot`), so
  no column was added; `Removed section` only when that version has no
  such section. The tick box's `aria-label` says when it was sent with
  `useLocalTimeWords` (`local-time.tsx`), the creator's own time as the
  card shows, never `toUTCString()`. The contact form's own questions are
  stored as "Name", "Email", "Message" by the Worker; a Form section's
  questions keep the words the creator gave them.
  20 a page (`ANSWERS_PER_PAGE`, the shared default); past the last page
  redirects to it. Answers stay cards, not table rows: every form asks
  different questions.
- **Download CSV** (`[data-answers-csv]`, the one primary button, "Download
  these as CSV" when filtered) is a GET to `/api/sites/<id>/answers` with
  the same query: every match, not just the page (`allFormAnswers`, up to
  `MAX_EXPORT`), `answersCsv` (BOM, CRLF, one column per question label so
  an Email column is shared, formula cells kept as text). 403
  `not_allowed` without `app:audience:manage`.
- `answer-list.tsx` (client): cards (`[data-answer]`, `[data-answer-new]`,
  `[data-answer-section]`), and with `app:audience:manage` tick boxes
  (`[data-answer-tick]`, `[data-answers-all]`), a bin per card
  (`[data-answer-delete]`) and "Delete N" (`[data-answers-delete-picked]`),
  each opening one inline confirm (`role=alertdialog`,
  `[data-answers-confirm]`) that posts `deleteAnswers` (`actions.ts`,
  `siteAction('manageAudience')`). Outcome `[data-answers-outcome]`.
- `keep-answers.tsx` (client, last on the tab, with `app:audience:manage`
  only, #663): **How long answers are kept** (`[data-answers-keep=never|<days>]`),
  a SelectField and Save posting `keepAnswersFor`. Off by default. When some
  answers are past the length chosen, the server saves nothing and sends
  back how many (`[data-answers-keep-ask]`); the second press posts `sure`.
  The lengths are `KEEP_WORDS` in `src/lib/answers-keep.ts`, which the
  database checks too: a new one needs a migration.
- Opening the tab marks every answer read (`markAnswersRead` in `after`).
- e2e: `e2e/answers.spec.ts` seeds `form_answers` straight into local D1.

## Links for your bios (Settings, `bio-links.tsx`, #462)

The row after Short links (`?open=bio-links#bio-links`,
`[data-setting-row="bio-links"]`). `BIO_PLACES` in `src/lib/bio-links.ts`
lists the places (Instagram … printed QR) with their `utm_source` and
`utm_medium`; `bioAddress` builds each address, cleaning tags with
`cleanTag` (`src/lib/clean-tag.ts`, shared with the Worker so what is
copied is what Stats reads; spaces become `_`, ids are dropped). The page
draws each row's QR on the server (`qrDataAddress`, so `?lv=qr` on scans);
the "Somewhere else" row is client-side and has Copy only, so no QR
encoder reaches the browser. Nothing is saved: every team member sees and
copies them. Hooks: `[data-bio-link=<id>]`, `[data-bio-address]`,
`[data-bio-qr]`, `[data-bio-custom]`, `[data-bio-hint=<tag>]`. The Stats
empty state links here first. e2e: `e2e/bio-links.spec.ts`. Under the
list, `AffiliateLine` (the person's own affiliate link, see Home).

## Growth (`/staff/stats`, #464)

Staff only (`requireStaff()` in the page and again in `rerunRollup`); linked
from `/staff` ("Growth"). `readStaffStats` (`src/lib/staff-stats.ts`) reads
D1's `page_stats_daily` up to yesterday plus today's totals from Analytics
Engine (`dailySql(…, 'all', …, { bySite: true })`), never deleted pages.
Lists across pages go through `foldSmall` (D10: under 5 is "(other)",
shown as "Others"). Activation is FUNNEL.md's (10 views and 1 link click
within 7 days of the first publish), counted for pages first published in
the range. Growing pages link to the live address only. "Sum a day again"
runs `runRollup` for a day in the last 90 (Analytics Engine's keep).
Hooks: `[data-growth-top] [data-stat]`, `[data-growth-days] [data-day]`,
`[data-growing=<handle>]`, `[data-growth-list=<id>] [data-row]`,
`[data-growth-through]`. e2e: `e2e/staff-stats.spec.ts`.

## Leads (`/staff/leads`, owner's plan 10 Dec 2026)

Staff only (`requireStaff()` in each page and again in every action in
`staff/leads/actions.ts`); in the Team menu. One table of every creator
the team researches, filtered and paged in SQL (`listLeads`): statuses
(several, one `status=a,b` parameter), platform, niche, language,
created in the last 1/7/30 days, a research batch, an order, and the
saved views as the table's filters (`LEAD_VIEWS`). The funnel strip on
top counts per status (`statusCounts`). Add lead (`new/`) and every form
on a lead (`[id]/`) use `useActionState`, so a refused save keeps what
was typed; a duplicate account shows "already in the dashboard" with
Open that lead and saves nothing. The status form offers only
`allowedMoves`; a lead marked Do not contact opens read-only. Hooks:
`[data-lead-table] [data-lead=<id>]`, `[data-lead-funnel]
[data-funnel=<status>]`, `[data-new-lead]`, `[data-account-row=<n>]`,
`[data-lead-problem=duplicate]`, `[data-status-form]`, `[data-lead-history]
[data-event=<type>]`, `[data-lead-locked]`. e2e: `e2e/staff-leads.spec.ts`.

Phase 2: the lead screen's **Page and showcase** card
(`[id]/page-panel.tsx`, a server component of plain forms, so every
step works without script): link a page by its address, unlink it, make
the showcase (platform + account, or empty for the account to message
first), record the check on every screen, and the share link (shown
only on one lead, never in the list) with Make share link / Make a new
link, or "The share link ended" when every link has ended. Actions in
`actions.ts` (`linkLeadPage`, `makeLeadPageShowcase`, …) answer with a
`done=` word from `DONE`. `syncLeadShowcases` runs when the list, a lead
or the API is read, and after a claim (`claims.ts`), so Claimed and
Expired appear on their own; history shows them as "Levuche, from the
showcase". View `link-expired` lists open showcases whose links all
ended. Since migration 0041 showcases and links don't end on their own
(a link turned off or replaced is deleted), so "The share link ended"
and `link-expired` only find links that ended before 0041, and Expired
comes from a removal, which still ends a showcase. The showcases screen asks for "The creator's account" (any
platform) and refuses a do-not-contact lead's page or account. Hooks:
`[data-lead-page]`, `[data-lead-page-site]`, `[data-page-missing]`,
`[data-lead-showcase]`, `[data-lead-test]`, `[data-lead-link]`,
`[data-share-link]`, `[data-link-expired]`, `[data-lead-claimed]`.

## Your pages (`/`, `src/app/(app)/(main)/page.tsx`)

Before anything else (after `finishPaidClaims`): a showcase claim waiting
in this browser (`pendingClaim()` in `src/lib/pending-claim.ts`, the
`lv-claim` cookie, path `/`, 15 days: `CLAIM_COOKIE_SECONDS`, since share links don't end) sends them to `/claim`, even with no
pages. Buildbase's own return address (`signIn(returnPath)`) lives 10
minutes in localStorage, so sign-up with an email code often lands here
instead of `/claim`; without this a new claimer went to `/new`. The
sign-in screen (`unauthorized.tsx`) names the page being claimed while the
cookie holds a live showcase (`[data-claiming]`), and `/claim` has
**Not now** (`POST /api/showcase/not-now`) to drop it. A dead link or a
claimed page reads as no claim, so nobody is bounced to a dead screen.
Test: `e2e/showcase.spec.ts` "someone with no account who presses Claim".

Only with two or more sites (none → `NoPagesYet` in
`src/components/invitations-waiting.tsx` when `hasInvitationsWaiting()`
in sites.ts finds one or an invitation link's `?bb=` is open, else `/new`,
decided on the server so the page never leaves before the SDK's list loads;
one → its Home, unless an invitation link's `?bb=` is on the address).
`InvitationsWaiting` there and on Home is the SDK's `PendingInvitations`,
not rebuilt (#435); the emailed link's screen is the SDK's own
`InvitationLanding`, mounted by its provider. A card for a page someone
else owns says their role (`[data-card-role]`) and "Shared with you", and
its button says View when they can't change it (`listSites` gives `role`,
`isOwner`, `canEdit`, #436; it asks Buildbase only about pages someone else
made, `ownerMembership`, and reads every page's row at once). Each card
(`[data-site-card=<workspaceId>]`, #25): the name linking to Home, the
status badge (`SITE_STATUS`, "Deleted" for a deleted one, `[data-status]`),
"Changes not live yet" when `hasDraftChanges` and a version is live, the
address (a link only while live), "Version N, published <day>" or "Not
published yet", and an **Edit** link (`Edit <name>`) to the editor, left
off a deleted site. No whole-card link: the card holds several links.

## Home (`/sites/[workspaceId]`)

Answers three things and nothing else: is my page up, what do I do next,
what's my link, and (once a version has been live) how is it doing: the
**Last 7 days** card (`stats-summary.tsx`, `[data-stats-summary]`, #461)
under "Your link" with views, link clicks, click rate, the top channel and
the link pressed most, and "See all stats" to `/stats?range=7`. The card
reads its own stats (`siteStats(siteId, 7, [three lists])`, so 4 questions
to Cloudflare and not the Stats tab's 12) inside a `<Suspense>`: the rest of
Home never waits for them, and `StatsWaiting` holds its place. When they
can't be read, or take over 8 seconds, it says so.

Everything else Home shows is asked for in one `Promise.all`: a read that
waits for another adds about a quarter of a second for everyone. Add a new
one there, not as an `await` of its own, and one only some pages need as a
condition inside it.

- Top: `h1` site name, status badge (`data-status`, label only: "Live",
  "Not live yet", "Taken down", "Paused by Levuche"; `src/lib/site-status.ts`),
  "Changes not live yet" badge for viewers only, `GuideLink sites`.
- Under the badge, once a version is live (also taken down or paused):
  `[data-live-version]` "Version N, published 30 Nov 2026, 14:10" (the browser's time zone, `LocalTime`)
  from `site.liveVersion` and `site.livePublishedAt` (#21, #25). The badge
  keeps its label alone: tests check `toHaveText('Live')`.
- One next-step card, editors only, first that applies: `back-online` when
  taken down and admin (`data-next="back-online"`, primary "Put back
  online"); `publish` when live or taken down with changes
  (`data-next="publish"`, primary link "Review and publish"; changes are
  `hasDraftChanges(site) || policiesChanged(written)`, as on Publish, so a
  policy published but not live yet counts; on a taken-down page, which
  only an editor who isn't an admin gets here, it says visitors see it
  once an admin puts it back online, not that they still see the last
  version); `setup` while
  first steps aren't done (and not paused) → `FirstSteps`. None when all is
  done. Changes waiting to go live beat optional setup (a live page with
  no policies yet still says "Review and publish" first). Tests that mean
  "no publish card" check `[data-next="publish"]`, not `[data-next]`:
  `FirstSteps` marks its own next step with `data-next` too.
- `FirstSteps` (`first-steps.tsx`, logic and `action` words in
  `src/lib/first-steps.ts`): "Get your page out", "N of 4 done"; done steps
  ticked, the next one bold with a filled number (`data-next`), later ones
  links; one primary link under it (`data-next-step`, the step's
  `action`). Policies' step ("Write or link your policies") links to
  `settings?open=policies#policies` and is done when `policyCount`
  (`src/lib/legal.ts`) is above 0: written policies, plus links for kinds
  not written, as the footer counts them. Home and the editor's setup strip
  both pass the written ones from `policyStore.list`.
  The links step opens `/edit?block=<id>` on the first `link-list` (else
  the first section after the header), not the profile, and counts as done
  only when something is typed in (`filled` looks inside lists and groups,
  so a link added and left empty doesn't count).
- A Link that opens a slow screen (the shell's places, first steps, a page
  in Your pages) holds
  `<LinkPending />` (`src/components/link-pending.tsx`, Next's
  `useLinkStatus`), a spinner while the next screen loads.
- **A button that sends a server action is `PressOnce`**
  (`src/components/press-once.tsx`; `TrackedSubmit` and `BuyButton` are the
  same with an event), never a plain `<button type="submit">`: it says
  `busy` ("Deleting…") at once and holds until the answer, so a slow answer
  never looks like a press that did nothing and a second press sends
  nothing. In a form with `useActionState`, hold it on that `pending`.
  `src/lib/press-once.test.ts` fails on a plain one.
- Selling notices (#351, `selling-notices.tsx`), after `BillingHoldNotice`,
  owner and admins only (`allows('seeSales')`; money notices, docs/ROLES.md):
  `section[data-selling-notice="dispute"]` "A buyer disputed an order"
  (link "See your orders", `/selling/orders`) and
  `section[data-selling-notice="payout-failed"]` "Stripe couldn’t pay you
  out" (link "See your payouts", `/selling/payouts`), words in
  `CREATOR_SELLING_WORDS.homeNotices`. Read by `sellingNotices`
  (`src/lib/selling-events.ts`) from Buildbase's events; a failed read
  draws Home without them. e2e: `selling-events.spec.ts`.
- Seller terms change card (#198, `terms-change.tsx`), editors only, first
  in the left column: `section[data-terms-change=<version>]` "Seller terms
  change on [date]" (after the date "Seller terms changed on [date]"), a
  `[data-fee-rise]` line for a fee rise (PROPOSAL wording, 30 days'
  notice, both for counsel), and "See what's changing" opening
  `Sheet#terms-sheet`: `[data-terms-change-line]` items, one
  `[data-section-net=<blockId>]` per live section on sale ("You get about
  $X, from [date] $Y"), or `[data-terms-cant-show]`, the link to
  `${site.websiteUrl}/seller-terms`, and Agree (a form for
  `terms-actions.ts` `agreeToSellerTerms`, which recomputes the card and
  records one `consents` row with the fee shown; the owner only, through
  `siteAction('connectPayouts')` (#438), others read `WHO_CAN.connectPayouts`). Agree shows only when the card is `ready`
  (the new fee is readable in Buildbase). The outcome is
  `?done=terms-agreed|terms-changed|terms-failed`, a
  `p[role=status][data-terms-outcome]`. The card comes from
  `loadTermsChange` (`src/lib/selling.ts`) and `termsChangeCard`
  (`src/lib/selling/terms-change.ts`): no card and no Buildbase read for a
  page that never agreed to the Seller terms. Nets use
  `feeSplitForNow` (`src/lib/selling/fees.ts`, Buildbase's rule plus
  `stripeEstimateFor`), which kit's `feeSplit` replaces.
  e2e: `seller-terms.spec.ts`, with the stand-in's `/e2e/fee-rule`.
- "Your link" card: address (a link when live), `status.detail`,
  `CopyAddress` with `share` (primary when nothing else is next, outline
  otherwise; none until live). `PausedNotice` when paused.
- Under it, once live, `AffiliateLine` (`src/components/affiliate-line.tsx`,
  `[data-affiliate-line="joined"|"join"]`): the person's own affiliate link
  (`[data-affiliate-link]`, levuche.com/?ref=CODE) with a compact
  `CopyAddress` "Copy your affiliate link", or one quiet line "Earn N% when
  people you bring buy a page" linking to /affiliates. `myAffiliate()`
  (`src/lib/my-affiliate.ts`) reads it on the server: the kept row in
  `affiliate_codes` when under six hours old, else Buildbase's
  `/me/affiliates` with the person's session (which also refreshes
  `sites.badge_ref` on their own pages when the code changed). null (no
  program, Buildbase down) shows nothing. About the person, not the page:
  every role sees their own. Same line on Publish's `data-live-link` card
  after the first publish (`done=published-1`) and under Settings > Links
  for your bios. No modal.
- Page check (#1650, `page-check.tsx`, rules in `src/lib/page-check.ts`),
  after the stats: a folded `<details data-page-check="open"|"done">` with
  "N of M ready" (`[data-page-check-count]`) and the next open line, for
  editors, once the page has something of its own or has been live; never on
  a paused page or a showcase. Each `li[data-check=<id>][data-done]` that's
  open says what's missing and has one outline link to the place to fix it,
  so it never competes with the next step's primary button. It reads the
  draft itself inside a `<Suspense>` (`PageCheckWaiting`). A new line goes in
  `pageCheck`, with a test, and only for something the creator can fix; it
  warns, never blocks (`publishProblems` does that), shows nothing to
  visitors, and promises nothing about Google. A check that agents get too
  is shared, not written twice (`hasOwnProfiles`, `draftAccessibility`,
  `draftPrivacyReminder`). e2e: `page-check.spec.ts`.
- Grid `grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_300px]`; the
  right `<aside aria-label="Preview">` (xl only) holds `PagePreview`, which
  draws the page at 390 px into a 300×520 box inside `<PreviewMode>`,
  `aria-hidden` **and** `inert`, with a bottom fade.
- Not on Home (moved to Settings): name, teammates, billing, sharing look,
  policies, search, taking the page down. No Edit or Publish buttons: the
  Page tab is one tap away.

## Starting layouts (`/new`, #18)

- `src/lib/starter.ts`: `STARTING_LAYOUTS` (links, the default; video;
  shop; minimal), each a list of block types after the `creator-header`.
  `starterBlocks(name, layout)` fills in only the page name; every required
  list starts empty, so a new page has nothing of the creator's own
  (`hasOwnContent` stays false) and publish asks for each empty section.
- The form's `[data-starting-layouts]` fieldset: native radios named
  `layout`, each with `aria-label` set to the layout's name and its hint as
  the description, a small drawing (`Sketch`) of the sections. Works before
  script loads; `createSite` reads it with `startingLayout()`, which falls
  back to links for anything the form never offered.
- Not yet: a single pack layout (packs, #32), a shop that sells (#28) and
  per-screen layouts (#9). The agents' `create_site` still uses the default
  layout.

## Preview screen (`/sites/[workspaceId]/view`)

- The draft, the live version and each earlier one, as visitors would see
  them, for every role (membership). `?show=draft|live|<n>` and
  `?screen=phone|tablet|desktop` (`readShown`, `readScreen` in
  `src/lib/page-view.ts`); `store.shown()` reads it: `too-old` for a
  version past the last ten (KEPT_VERSIONS), `none` when nothing is live
  or there's no such number.
- The page is an `<iframe sandbox>` (`VIEW_FRAME_SANDBOX`: scripts and
  popups, no forms, no same origin, no top navigation) of
  `/view/<id>/<shown>/<page or policy slug>` (`src/app/view/…`), drawn at
  390, 820 or 1200 px and scaled down to fit. That address is under
  `PRIVATE_PATHS`, so it loads no tags, and sends `VIEW_PAGE_SANDBOX`,
  `frame-ancestors 'self'` and `X-Frame-Options: SAMEORIGIN`. It still
  calls `getSite`, so only the page's team can open it.
- A version draws with `pinnedPolicies` and its own `pinnedSales`, as it
  would go live again; the draft with `newestPolicies`, the live version's
  prices and every selling section (`preview: true`), as Publish's look.
- The picker is a list from 1024 px and a select (`#view-show`, "Show")
  below it. Its label sits beside the select, not around it: a `<label>`
  around a `<select>` takes in the option text, so its name isn't "Show".
- Go back to this version posts `rollbackSite` with `from=view`, which
  sends the answer back to `viewPath(id, n)`. Ways in: Earlier versions'
  "Look at your draft and each version" and each row's "Look at it", and
  Publish's look at the page.
- A preview link (the sites Worker) never shows this screen or a version.

## Settings (`/sites/[workspaceId]/settings`)

- **When a change goes live** (#697; owner, 24 Dec 2026: keep the Save
  buttons, don't autosave here, because some settings are public at once):
  each setting visitors see carries one `WhenLiveNote`
  (`src/components/when-live.tsx`, `[data-when-live=publish|now]`), with the
  words in `src/lib/when-live.ts`. Give a new setting one, and don't write
  the timing into its own text.
- One card (`data-settings`, `max-w-2xl`) of `SettingRow`s
  (`src/components/setting-row.tsx`, native `<details>`, `data-setting-row`,
  title plus what it's set to now, chevron). In view: **name** ("Name, picture
  and address", Buildbase's general settings via `SiteSettingButton`, then
  `change-handle.tsx` for admins: `[data-held-handles]` and the "Change
  your address" form, checked as typed by `useHandleCheck` in
  `src/components/handle-check.ts`, shared with `/new`),
  **sharing** (`ShareLookSettings`), **links** ("Short links and QR codes",
  `short-links.tsx`, #30: a `[data-short-link=<name>]` row each with its
  QR code drawn on the server with ui's `qrEncode`/`qrSvg` as an SVG data
  address, Copy link, Download QR code and "Change where it goes"
  (`changeShortLink`, intent save or remove); then the "New short link"
  form (`addShortLink`); a note when the page isn't live),
  **policies** (`PolicyCards`, `policies/policy-cards.tsx`; viewers
  see the cards with no forms), **payment** (`BILLING_VIEW` only, "Bought" / "Not bought
  yet", Buildbase's subscription tab),
  **selling** ("Selling", `selling/settings-row.tsx`, #187: only where
  `sellingVisible`; `seeSales` reads it, anyone else is told to ask an
  admin; until the page can sell, "Set up selling…" and a Start selling
  link; then Buildbase's own screens under three headings: Payments and
  payouts (`SellerPayments`, `canManage` = `connectPayouts`), Products
  (`SellerProducts`, `sell`), Files buyers download (`DownloadFiles`,
  `sell`, see below) and Orders and refunds (`SellerOrders`, `sell`), from
  `selling/seller-screens.tsx`; Buildbase checks each again),
  Selling > Bookings (#372, `selling/bookings/page.tsx`): Buildbase's
  `SellerBookings` in `SellerCalls`, with our line over it for overbooked
  ones still to come, then `CallSetupCards` (#265, `call-setup.tsx`, only
  with `sell`: the SDK's `useCalendarSync`, the calendar whose busy times
  block slots and how each call gets its link; an account is offered only
  once Levuche's own app with that company is saved in Buildbase and its
  platform switch is on, `available`; the publish check `call-place` asks
  `callLinks` only for a call with no link or place of its own), then the
  private calendar address (`setBookingFeed`,
  `sell`, refuses an agent's token). Its menu row shows only once Buildbase
  has the `call` type,
  Selling > Discount codes (#263, `selling/codes/`): our own screen on
  Buildbase's codes, since the SDK's hook reads one page and hides why a
  save was refused. `seeSales` reads it, `sell` changes it, and after each
  change `keepCodesInStep` tells the buy page whether to ask for a code.
  Its menu row shows only with `DISCOUNT_CODES` on,
  **team** (#434: "N people" from `memberNames`, the person's role and what
  each role does, `SiteSettingButton tab="users"`: Buildbase's own members
  screen does invite, roles, remove, seats and invitations, themed by the
  SDK's CSS, so don't rebuild it (its invitation list keeps answered ones,
  so `ui.messages` in `buildbase-provider.tsx` heads it "Invitations"); then `leave-page.tsx`, `[data-leave-page]`,
  for everyone but the owner: a Sheet, then the server action `leavePage`
  (`leave-actions.ts`: `bb.users.remove` with their own id, then emails the
  owner after the answer, `src/lib/team-email.ts`, #441), then
  `rememberLeft` and `refreshWorkspaces()`, since Buildbase's own Leave sits
  in its hidden danger zone; the owner gets "delete it instead").
  The Footer row also holds `BadgeSetting` (`badge-setting.tsx`, #8):
  with the `no-badge` add-on a checkbox (`saveShowBadge`, edit, applies at
  once, refused without the add-on), "Paid until <date>" (`badgeShown().until`,
  from the held rows like domains' `paidUntilFrom`) and "Renew for another
  year" while Buildbase still sells one (one-time 365-day offer, two held at
  most); without it "Hide the badge for $X a year" (`BuyForm`,
  `allows('buy')`) or "Ask an admin"; can't read: says so. The row's value
  adds ", no badge" when hidden. Hiding the badge also takes "Made with
  Levuche" out of the footer (#659, owner's yes 24 Dec 2026), so the box
  reads "Show the badge and “Made with Levuche”".
  Then **More**, closed, holding
  `Part`s (`data-more`, h2): versions (`EarlierVersions`), private
  (`PrivateLink`, both in `versions.tsx`), tags (`TagLinksSetting`), search
  (`SearchSetting`), visibility (admins, live or taken down: "Take your
  page down" danger / "Put back online"), then delete last (the owner,
  "Delete this page", `delete-site.tsx`, #26: `[data-delete-site]` form,
  type the handle, checked by `pattern` and again in the `deleteSite`
  action; says the 30 days and, when bought, that deleting doesn't refund).
- A deleted page (#26): Home calls `getSite(id, true)` and shows
  `deleted-site.tsx` (`[data-deleted-site]`, "<name> is deleted", the date
  it goes for good, "Bring it back" for admins via `restoreSite`, "Make
  another page"). Every other screen's `getSite(id)` redirects there. Home
  runs `after(purgeOldSites)` to empty pages past the 30 days.
- Deep links: `?open=<row>`; a part of More (`IN_MORE`) opens More. Add
  `#<id>` to scroll. Actions that land here (rollback, private link) use
  `done(..., 'versions')` in `publish/actions.ts`, which redirects to
  `settings?open=versions&done=…`; `outcome()` (`publish/outcome.ts`) words
  the status line for both screens; a pack's `done=pack-…` is worded first
  by `packOutcome` (`src/lib/packs.ts`).
- Rows start closed, so their buttons aren't in the page until opened. An
  e2e test that presses something in a row goes to
  `settings?open=<row>#<row>` first (roles.spec's leave test waited 30 s
  for "Leave this page" in the closed Team row and broke `dev` after #493).
- `SiteSettingButton` (`site-switcher.tsx`) is an outline button that opens
  a Buildbase settings tab ('general', 'users', 'subscription'). It is
  never disabled (#702, it read as switched off while Buildbase loaded): a
  press before Buildbase's current workspace is this site is kept
  (`aria-busy`) and opens the tab once it is. Don't redesign those
  screens.
- Settings actions revalidate with `revalidatePath(path, 'layout')`, and a
  row's `<details>` stays open across the re-render because `open` doesn't
  change.

## Own domain (`/sites/[workspaceId]/domain`, #591)

A screen of its own under the Settings tab (owner's ask, 8 Dec 2026),
opened from Settings' "Your own domain" row and Home's lapsed notice. That
row says the yearly price too ("…for $X a year", `[data-domain-price]`,
`priceWords(domainOffer(offers))`, #704) where own domains are open and
Buildbase lists the offer, and "as a yearly extra" where it doesn't.
States (`data-domain-state`): `not-bought`, `no-domain`, `checking`,
`pointing`, `live`, `lapsed`. Buy and Renew use `BuyForm` with `feature="domain"`
(`buy`), which returns to `?done=paid|not-paid|...`; Add, Check again and
Remove use `siteAction('manage')` in `domain/actions.ts`. A form that
disappears with its state (Remove) redirects with `?done=removed` so the
page itself says what happened; Check again needs no line once live, as
the page then reads "Live". Home's link is the domain once it's live.
Reminder emails before the year ends aren't built yet (#590): don't
promise them on screen.
Words (owner, 8 Dec 2026): never "buy" for the domain. The offer state
shows `DomainPreview` (address now and with a domain, and "What stays the
same": the levuche.page link stays, page, stats and short links don't
change). Buttons: "Add your own domain, $X a year", "Keep your domain
another year" (paid), "Turn your domain back on" (ended). The records
step says to type only the first part of the name when the DNS host adds
the domain itself.

## Editor (`/sites/[workspaceId]/edit`)

- **Several pages** (#22): `edit/page.tsx` picks the page (`?page=`, else the
  `?block=` section's, else Home) and draws `PageStrip` above the editor when
  the site has several or may add them (`sitePagesOn`, the deploy's
  `SITE_PAGES`). `FreshEditor` is keyed by the page's id, so nothing of one
  page stays in the next. The strip's changes are `edit/page-actions.ts`
  (`siteAction('edit', …)` and `savePart` with `PART.page` or `PART.pages`),
  then `router.refresh()`. With several pages the Publish sheet only sends
  people to the publish screen: the sheet checks the page that's open, the
  screen checks them all. A link into the editor for something that isn't a
  section needs `?page=<id>`.
- **Ask an AI agent** (user's ask, 17 Dec 2026): `edit/ask-agent.tsx` in
  the editor's bar, before Publish (`[data-ask-agent-open]`, an icon with a
  Tip under md, words from md up). A `side` Sheet (`#ask-agent`) of four
  steps from `ASK_AGENT_STEPS` (`src/lib/ask-agent.ts`): connect (the MCP
  address with Copy), ask (an optional wish and `agentPrompt`, which names
  the page's name, address and `site_id`), see (Reload, and the private
  preview link while it's on, else a line to Settings), publish (closes the
  sheet and opens the editor's Publish sheet, or `WhoCan publish`). Progress
  lives in `localStorage` under `progressKey(workspaceId)`, read through
  `useSyncExternalStore` so the server and first render show none; the
  button adds "· 2 of 4" while part way. `page.tsx` passes `agent` only
  where `agentsOn && can(SITE_EDIT)`, and reads the preview token only then.
- **Section saves are compare-and-set** (2 Dec 2026, for AI agents): each
  block carries `updatedAt`, `page-editor.tsx` keeps the last one it saw per
  block (`savedAt`, set from `initialBlocks` and by `seen()` after an add)
  and chains each block's saves (`saving`), and `saveBlock(..., savedAt)`
  writes through `updateBlockIf`. If an agent or another tab changed the
  section since, nothing is saved and the editor shows "This section was
  changed somewhere else… Reload to see the latest." Always save a block
  through `saveProps`, never `saveBlock` directly.
- **Design and arrangements are compare-and-set too** (#437):
  `useCheckedSaves(initial, send)` (`src/lib/use-checked-saves.ts`) keeps,
  per key, the value last known saved, queues saves one after another and
  hands `send(key, next, seen)`. `useDesignSave` and `useFrameSave`
  (`edit/use-page-saves.ts`) are the one way the editor and the Brand
  screen save the design and the page layout; the arrange board saves each
  screen through `useCheckedSaves` in `page-editor.tsx`. The policy editor
  sends `savedAt` (the draft's `updatedAt`, moved on by each save's answer)
  the same way.
- **Settings forms send `seen` too** (#437): `useSeen(initial,
answer?.seen)` and `<SeenField>` (`src/components/seen-field.tsx`) put
  what the form last knew was saved in a hidden `seen` field, moved on only
  by the form's own successful answer (never by a refresh). The action
  reads it with `seenIn(form, reader)` (`src/lib/seen.ts`) and answers the
  new `seen` when it saves. Sharing, link tagging, the footer and each
  short link work this way.
- **A refused save names who** (#437): every dashboard save of a shared
  part goes through `savePart` (`src/lib/saved-part.ts`, app-data skill),
  so the refusal reads "Sam changed this section a minute ago, so your last
  change wasn’t saved. Copy anything you want to keep, then reload to see
  the latest." ("Sam’s AI agent", "You, in another tab or window,", "A
  former teammate", or "Someone else" when unknown). `<TeammatesNote>`
  (`src/components/teammates-note.tsx`, `teammatesAtWork(access)`) shows on
  /publish and in the editor's publish sheet who else changed the draft in
  the last 10 minutes; it never blocks publishing.
- **Memory shared by routes and pages** (Dec 2026): Next can load a module
  more than once in one server (a route handler and a page are separate
  entries), so a module-level `Map` the sign-out route clears may not be the
  one pages read. Keep such state on `globalThis` under a `Symbol.for` key,
  as `src/lib/session-memo.ts` does; e2e caught it in auth.spec ("signing
  out ends the session on levuche.com too").
- **A remembered guest** (Dec 2026, #1111): the profile memo kept a guest's
  answer for 30 seconds after they gave an email, so the checkout still saw
  a guest and sent them back to Save my page. `getUser` never remembers a
  guest (`sessionMemo`'s `keep`); anything that changes who someone is
  must not be read from the memo. e2e caught it in guest.spec.
- **The stand-in's sign-in races the test** (Dec 2026, #1114): in e2e the
  mock Buildbase's `/hosted` page sends the browser straight back signed in
  as `e2e-session`. A step that ends in the app's own sign-in (Save my
  page, Sign in and keep this page) then races the test's `signInAs`, and
  `/move` runs twice (`/?moved=missing`). Block it first, as a person
  would wait at sign-in: `page.route(`${MOCK}/hosted**`, (r) => r.abort())`.
- **Long showcase tests** (Dec 2026): the quick copy added wrangler d1 reads
  to showcase.spec's permanent test, which went past 30 s on CI. Give such a
  test `test.setTimeout(60_000)`, and after a staff confirm wait for its
  status text before checking the row or leaving the page.
- **Saving too fast** (scale check, Dec 2026): `siteAction` asks
  `SAVE_LIMITER` (120 saves a minute per person, in `wrangler.jsonc`;
  `savesUsedUp` in `src/lib/limiters.ts`, which lets the save through if
  the limiter fails) after the role check, and refuses with `TOO_FAST`
  ("You're saving faster than Levuche allows. Wait a minute, then try
  again.") through the action's own refusal, so it shows where that
  action's other refusals do and nothing is saved. Not counted: actions
  that can only throw (publish, Seller terms, taking a page down), reads
  and the add-on purchase (`limited: false` on the guard). An action whose
  refusal goes back with a fixed `?done=` code must map `TOO_FAST` to its
  own code (the policy page's `too-fast`) or set `limited: false`, or the
  person reads the wrong reason. 120 rather than 60 because the policy
  editor autosaves every 1.2 s.
- **Access changes while a screen is open** (#437): a refusal from
  `siteAction` also calls Next's `refresh()`, so a lowered role redraws the
  screen read-only while the refusal's words show. Someone taken off the
  page gets `sites/[workspaceId]/not-found.tsx`: `PageGone`
  (`src/components/pages-on.tsx`) says "You’re no longer on this page" only
  to a browser that had opened it (`RememberPageOn`, drawn by the app shell,
  kept in this browser alone), "You left this page" where they left it
  (`rememberLeft`, cleared when they're back on it), and a plain not-found
  to anyone else, so it never tells who's on which page.
- Making a page (`new/actions.ts`) redirects to the editor, not Home (#18).
  e2e `makeSite` helpers wait for `/edit` and then `goto` Home, so tests
  that start on Home keep working; new tests can stay in the editor.
- Until the first publish, `edit/page.tsx` passes `setup` (the policy link
  count) and the editor draws `SetupStrip` (`[data-setup-strip]`,
  `[data-setup-count]` "n of 4 steps done", "See your steps" to Home). It
  counts `firstSteps` from the editor's current blocks, so it moves as soon
  as a link is added. Not shown to viewers.
- Design tab (#3): a "Sections | Design" switch (`[data-editor-tabs]`,
  `aria-pressed` buttons) above the left column. It is a `<form method="get">`
  of submit buttons `name="tab"`: once the script runs a click switches in
  place (`preventDefault`), and a click before hydration reloads on `?tab=`,
  which `page.tsx` reads (a click before hydration was lost, 1 Dec 2026).
  A section's Edit on the page and a setting picked there (`showSettings`,
  `picked`) switch back to Sections, or nothing shows from Design. The
  switch swaps the section list for `edit/design-panel.tsx` (h2 "Design"; the h2 "Sections" only shows on its
  tab). It picks a look (`[data-look]` tiles over `SITE_LOOK_NAMES`; a
  page with an example's theme has **no** look, the 22 example themes
  being none of the six, so under the hint `[data-design-no-look]` says
  "None of these is picked: your page has the <name> theme from an
  example" from `exampleThemeOn(design)` in `example-start.ts`, which
  matches on the theme's main colours, or "colours of its own" when none
  matches; never tick a look the page doesn't have, #701), two
  colours ("Buttons and links", "Page background"), a page background
  (`[data-page-backgrounds]`, `PAGE_BACKGROUNDS`: Plain, Glow, Fade, Two
  colours, Dots, Grid, Stars, and "Where the glow starts" for a glow, "Which way
  it runs" (`GRADIENT_ANGLES`) and the checkbox "Drift across once as the
  page opens" (`[data-gradient-move]`, `withGradientMove`: ui's
  `move`, a 4.8 s drift behind `prefers-reduced-motion: no-preference`, so
  it needs no pause button and no script) for Two colours; the checkbox
  "Twinkle as the page opens" (`[data-stars-twinkle]`, `withStarsTwinkle`,
  on by default, at opacity 24) for Stars, ui's `stars` pattern drawn as a
  mask on the page's `::before`, so its computed `background-image` stays
  `none` and a test reads the `::before` mask instead; "Drift"
  (`[data-background-drift]`, `BACKGROUND_DRIFTS` and `DRIFT_SPEED_CHOICES`,
  `withBackgroundDrift`: ui's `drift` and `driftSpeed`, app#999) for Glow,
  Dots, Grid and Grain (ui's `DRIFT_PATTERNS`), which keeps moving, so ui
  draws the page's pause button with it, a CSS switch before any script;
  then "A picture", with
  `[data-page-picture]` holding "Pick one of ours" (`[data-ready-pictures]`,
  `BACKGROUND_PICTURES`), the upload, "Page colour over it", "Which part
  shows", "Fade from" (`PICTURE_FADES`, `withPictureFade`: ui's `fade` at
  `DEFAULT_FADE_STRENGTH`) and "Soften the picture" (`PICTURE_BLURS`,
  `withPictureBlur`: ui's `blur`, within `MAX_BLUR`), each through
  `fitBackground`, and kept by `withPagePicture` with a new picture. There
  is no lighter cover than More picture: `fitBackground` raises any fainter
  `dim` (even ui's `MIN_COVER`) back to what the page's colours need; then "Your own layers" (C10, ui's `layers`), whose list is
  `[data-page-layers]`: `SettingsFields` with ui's
  `BACKGROUND_LAYERS_SETTING` and values `{ type: 'layers', layers }`,
  inside `PictureUploads.Provider` from the panel's `upload`. Every change
  goes through `withPageLayers` (read like a saved theme, then
  `fitBackground`, which makes ui's layers gentler until words read); an
  empty list is Plain. The ready-made "A glow with dots" (`dots-glow`) is
  such a list: `designPageBackground` calls dots then one glow with no own
  colours `dots-glow`, any other list `layers`, and `startingLayers` opens
  "Your own layers" from the list it has, dots over its picture, or
  `dots-glow`. Keep new preset labels from starting with an existing one's
  name: e2e picks them by `/^Name/`), a font (`DESIGN_FONTS`: four single fonts, then four pairs whose
  `display` goes on names and headings over plain words; `withFont` always
  sets `displayFont`, to the pair's or the same font, since `designTheme`
  lays the design over its look and a look's own display font, like
  Bold's, would otherwise stay on headings; `designFont` matches font and
  display, so Bold reads as "Heavy and plain"; ids reach agents'
  `set_design` too). C11 replaced the font tiles with `FontFields`
  (`font-fields.tsx`, `[data-design-type]`): Headings, Words set apart and
  Words are `FontPicker`s (app#1138; `[data-font-field]` on each row) over
  ui's `SITE_FONTS`, the free catalogue and "Your fonts", with the Pairs
  tab on Headings and Words (`withFontPair`). A catalogue pick is saved as
  its `g:<id>` reference (`fontStackFor`, `isDesignFontValue` in
  `readDesign`); device and uploaded fonts stay font lists, so older
  designs read the same. A section's `font` and `headingFont` (Style) are
  choices over device lists and `g:` references (`sectionFont` in
  `blocks.ts`), drawn as `FontControl` (`settings/font.tsx`); the editor
  gives it the page's free fonts through `PageFonts`
  (`pageCatalogueFonts` in `src/lib/page-fonts.ts`) so it stops at 20
  families. Text styles (app#1142): under the fonts, `[data-design-text-styles]`
  edits `design.typeScale` (ui#465) with `TYPE_SCALE_SETTINGS`
  (`src/lib/type-scale.ts`, one group per role) through `SettingsFields`,
  saved with `withTypeScale` (a role replaces, null clears; kept across
  looks), warnings from `typeScaleWarnings` under each role, "Start from
  the look's styles" (`lookTypeScale`) and "Back to the look's own". A
  section's `textStyles` look setting (Own text styles, ui#466) offers only
  the kinds of words it draws (`ownTextStyles`/`blockTextParts` in
  `blocks.ts`), warned by the `textStyles` style check. A text style's
  `family` is drawn as `TextStyleFontControl` (`settings/font.tsx`): As
  set, Heading, Words, or Another (the `FontPicker`, device id or `g:`).
  The Design tab also sits in `PageFonts`, so its pickers count the
  page's 20 too; `sectionCatalogueFonts` counts `textStyles` and any
  card's `*Style` family. Then Text size radios, and "Your own
  fonts" (upload through `fontUploader`, a POST of the raw file to
  `/api/sites/<ws>/fonts`). `withBodyFont`, `withHeadingFont` (null:
  headings follow words), `withTextSize`, `withOwnFont`, `withoutOwnFont`;
  `withFont` still maps an old preset onto the pair (a pair sets
  `headingFont`, a single font removes it). Words set apart (the reference
  page rebuild) take their own font (`highlightFont`, the "Words set
  apart" select, `withHighlightFont`, null: they follow the headings) and
  colour (`highlightColor`, `HighlightColorField` under the page colours,
  `withHighlightColor`). A colour that fails `highlightColorProblem` (ui's
  `highlightColorIssue`, 3 to 1 as a title needs, every version of an auto
  page) isn't kept and the field says why; one small words draw in a shade
  says which (`highlightShades`, #731); `designTheme` drops one a later page colour
  made unreadable; a new look clears both. Headings and subheadings (#3)
  take their own colours the same way: `headingColor` and
  `subheadingColor`, two `HeadingColorField`s
  (`[data-design-heading-colour]`) under Words set apart,
  `designHeadingColor`, `withHeadingColor(design, kind, colour)` and
  `headingColorProblem` (ui's `headingColorIssue`). ui draws them only on
  headings without a colour of their own, outside cards with their own
  fill, coloured tones and sections with their own colours. On an `auto`
  page each version has its own (ui 0.27.0's `darkHeadingColor`,
  `darkSubheadingColor`): the field takes the "Colours for" version
  (`version` on every helper, keyed by version so a refusal resets), and
  `designTheme` gives a dark version with none of its own its text colour,
  because ui would otherwise carry over the light colour, checked on light
  only. `withScheme` drops the dark ones off `auto`. A section's own `highlightColor`
  (in `LOOK_NAMES`) is checked by the same rule on its tone
  (`sectionHighlightProblem`, in `publishProblems` and the editor's Publish
  sheet); and
  "Movement" (`[data-design-motion]`, C12: "How
  sections appear", `[data-design-entrance]`, `DESIGN_ENTRANCES` over ui's
  `SITE_ENTRANCES`, labels from `PAGE_MOTION_SETTINGS`; `withEntrance`
  leaves `none` out of the saved theme, `withLook` keeps the entrance; and
  "Links and cards under the pointer", `[data-design-hover]`,
  `DESIGN_HOVERS`; `designHover` is the design's own, else its look's,
  and a new look brings its own back; then each of the page's other
  motion choices, one fieldset each (`[data-design-motion-choice=<name>]`,
  `DESIGN_MOTION_CHOICES` over `MOTION_CHOICE_NAMES`: `entranceWhen` from
  #766, `tap` from #767, `attention` from #785), with ui's label, help and options as they are; `withMotionChoice`
  leaves the default out of the saved theme, `readDesign` and `withLook`
  keep the rest, and set_design takes each as its snake_case field
  (`entrance_when`). Add a new page motion choice by name to
  `MOTION_CHOICE_NAMES` and nothing else. A section's own `motion` (When it
  appears, with Already there) and `itemEntrance` are in `LOOK_NAMES` on
  Style, and so are its `hover`, `cardHover`, `buttonHover`, `rowHover`
  and `tap` (#767), and its `attention` (Catch the eye, #785). Picking
  Catch the eye in `change` takes it off every other section of the page
  (`attentionTakenFrom` in `src/lib/attention.ts`) and shows
  `attentionMovedWords` under the setting through `sectionSettingNote`'s
  `attentionMoved`. Picking a hover or tap there, or on the Design tab,
  previews it for `HOVER_PREVIEW_MS` (`src/lib/hover-preview.ts`): the
  editor sets ui's `data-hover-preview` (`press` for a tap) on the
  section's frame, or on `[data-preview-screen]` for the page. ui animates `SitePage`'s children and
  `SiteGrid`'s blocks, CSS only, so CreatorPage needs nothing more); and
  "Rows of the page" (`[data-design-rows]`, `DESIGN_ROWS`: `auto` or
  `even`, ui 0.18.0's `SiteGrid rows`. Kept in the design as `rows: 'even'`
  and left out for `auto`; `withLook` keeps it; `designTheme` passes it on
  (`PageTheme`) and `CreatorPage` gives it to the beside grid, so the
  editor, private links and levuche.page all draw `data-rows="even"` with
  no call site to change. It is site-wide, in the theme, on purpose: a
  column on `pages` would have needed a migration and a new save path);
  and
  "Every section" (`[data-design-every-section]`, #770: ui's
  `PAGE_SECTION_DEFAULT_SETTINGS` through `SettingsFields` with path
  `sectionDefaults.`, saved by `withPageSectionDefaults(design, values,
{ typing: true })` so a half-typed colour stays, and read back by
  `readSectionDefaults` in `readDesign`; the section style checks run on
  it too (`pageStyleWarnings` in style-checks.ts), shown under each group
  through `SettingNote`; "Back to each section's own"
  (`[data-design-every-section-reset]`) clears all four; `withLook` keeps
  them. A section's blank Shadow, Card style or Button style, or its badge,
  gets a note from `sectionSettingNote` (`src/lib/setting-notes.ts`) saying
  it follows the page's), and
  "Size and spacing" (`[data-design-sizing]`, C18:
  ui's `PAGE_SIZING_SETTINGS` in words (#706), `SizeFields` in
  `size-fields.tsx`: Small, Medium, Large or Custom for each
  (`[data-size=<key>]`, `data-size-step`), from `src/lib/size-steps.ts`. The
  design keeps pixels as before; the page's usual size (`usualSizing`) is
  always one of the words, picking it saves nothing, and a number that
  matches none reads as Custom, which opens the slider and box
  (`sizingFields(design, frame)`); `withSizing` per key, `withoutSizing` behind "Back to the usual sizes"
  (`[data-design-sizing-reset]`); `withLook` keeps width and gap, drops
  exact corners), "Custom style" (`[data-design-custom-style]`, C19: ui's
  `PAGE_CUSTOM_STYLE_SETTING` through `SettingsFields`, saved by
  `withCustomCss`; kept as typed by `readDesign`, drawn only once ui finds
  nothing to change, by `designTheme`; `designProblems` lists the rest for
  Publish). A section's own custom style is the look's `customCss`
  (`LOOK_NAMES`, on its More tab). `LongTextControl` hands a `rich` field
  (ui's settings, app#1151) to `RichTextControl` (`settings/rich-text.tsx`,
  Tiptap: toolbar of toggles, native selects for line style, size and
  colour, the font picker for a word's font; saves `editorDocText`, markdown
  when it says the same, else a rich document, `src/lib/rich-editor-doc.ts`;
  `PageFonts` gives it `own` fonts and the card `fill` for warnings), and a `cssScope`
  field to `CustomStyleControl` (#729): a code font, typed CSS kept in the
  box until **Apply** (`[data-style-draft]`, Apply and Cancel), checked
  `STYLE_CHECK_PAUSE` ms after typing stops, every ui issue listed by line
  (`[data-style-issues]`, each line a button that selects it with
  `lineRange`), the count spoken in `[data-style-count]`, and Apply with
  problems left refused (`[data-style-held]`). While unapplied, the typed
  style shows in the preview through the `StylePreview` context
  (`style-preview.ts`): the page editor keeps `stylePreviews` by `site` or
  block id and draws them over the design and the section's props. Its count shows from the first letter
  (`LengthCount always`), and a paste that would run past `maxLength` is
  kept out whole with ui's own sentence (`styleTooLong`,
  `[data-style-too-long]`, #728): the box's `maxLength` alone cut pastes
  short and said nothing. The limits are ui's (`MAX_SECTION_CSS`,
  `MAX_SITE_CSS`), never copies; the save action, Publish and agents give
  the same sentence through `lengthProblems`
  and the frame. Design saves through `saveDesign` (debounced on the
  `'design'` timer key) into `sites.theme`; the frame through
  `savePageFrame` into `pages.frame`. Both go live with the next publish.
  The tab is kept in the address by `chooseTab` (`history.replaceState`,
  `?tab=design`, which `page.tsx` reads), so a reload or a fresh read stays
  on it; always switch through `chooseTab`, never `setTab`.

- `src/lib/design.ts` owns the theme: `readDesign` is the only way a saved
  theme reaches CSS (render, draft link, Home, editor all call it), and
  `designTheme(readDesign(raw))` is what `CreatorPage` gets. A page that
  never picked a look stores `{}` and `designTheme({})` is `{}`, so old
  pages keep ui's default look; never default it to a look. `withAccent`
  and `withBackground` run `fixContrast`, and `design.test.ts` checks every
  look × colour passes `contrastIssues`. Under each colour picker,
  `ColorField` shows ready colours (`ACCENT_PRESETS` light/dark, chosen by
  whether the page colour is dark, and `BACKGROUND_PRESETS`, four light then
  four dark) as `aria-pressed` buttons in a group named "Ready accent
  colours" / "Ready page colours" (keep "Buttons and links" and "Page
  background" out of those names: e2e finds the pickers by label, exact).
  Beside each picker is a box for its code ("Buttons and links: colour
  code", `hexCode` reads #rgb or #rrggbb with or without #, Enter or
  leaving it applies, a wrong code says so and changes nothing). A test
  checks each ready accent reads at 3:1 and `withAccent` keeps it as is.
  The colour the creator picked is kept (#247): `withAccent` records it in
  `design.picked` (`light`, and `dark` for a page with two versions;
  `readDesign` keeps hex codes only, `designTheme` drops it), the field
  shows `pickedAccent`, and `accentMoved` gives the shades the page uses
  where `fixContrast` moved it (buttons 3:1, links 4.5:1), which the note
  under the field names ("Shown a shade darker on your page so buttons and
  links stand out: …"). `pageForPicked` finds the first `BACKGROUND_PRESETS`
  colour that shows buttons exactly as picked, offered as "Keep it as
  picked on a … page". `withBackground` and `withScheme` fit the pick to
  the new page afresh, so it comes back as picked where it reads;
  `withLook` and `withLookColors` forget it. Keeping the exact colour on
  any page (a border doing the contrast work) needs ui's buttons first. The page background is
  `SiteTheme.background` (ui 0.8.0): `readDesign` keeps glow, gradient,
  pattern, picture and layers through ui's `cleanPageBackground`, a picture
  (a layer's too, through `keptLayers`) only on https or uploaded here (`isPictureAddress` in `src/lib/pictures.ts`,
  the same test a block's picture field passes). The panel uploads through
  the editor's `pictureUploader` (field name `background`, 2000px) and the
  shared `PictureUpload` button (`settings/picture.tsx`, re-exported from
  `settings-fields.tsx`).
  `withPagePicture` starts at ui's `MIN_DIM` and lets `fitBackground` raise
  it to the lightest readable cover; `PICTURE_COVERS` (no look
  reads below about a 67% cover, so More picture is `MIN_DIM`, fitted) and `pictureCover` pick the
  nearest fitted cover. The panel remembers the last picture in state, so
  another background and back keeps it. `draftFiles` and the editor's
  `page.tsx` include `ownFiles(theme.background)`, and a gone picture is
  `MISSING_BACKGROUND` under the Design fix; `sweepFiles` already keeps
  files named in `sites.theme`.
  Ready pictures (`src/lib/background-pictures.ts`, `BACKGROUND_PICTURES`)
  are our own, drawn by `scripts/backgrounds.py` (Python, Pillow, NumPy,
  seeded) into `public/backgrounds/<id>.webp` (2000 × 1250, under 150 KB,
  tested) and `public/backgrounds/small/` for the picker. A page keeps the
  full address on the app (`backgroundPictureAddress`, `${appUrl}/…`), so
  the live page loads it from the app like an upload, and no upload check
  (`draftFiles`) looks for it. `isPictureAddress` takes those addresses on
  http too, for local tests. A changed picture needs a new id, because
  browsers keep the old file. Picking one keeps the cover and position of
  the picture it replaces.
  Every change that touches colours, the look or the background runs
  `fitBackground` (ui's `fixPageBackground`: a fainter glow or pattern, a
  softer gradient through ui's gradient `strength`, or a stronger layer on
  a picture), so pick a look with `withLook`, not `lookDesign`, to keep the
  background. A gradient restarts from strength 100 each time, so new
  colours can make it stronger again. A gradient with `accent` in its
  stops is Two colours, any other is Fade (`designPageBackground`).
  `designProblems` adds ui's `pageBackgroundIssues` to `contrastIssues`.
  Light, dark or the visitor's device (ui 0.9.0, `[data-design-schemes]`,
  `DESIGN_SCHEMES`): `withScheme` swaps in the look's version for that
  scheme (`lookDesign(look, scheme)` is ui's `lookTheme`) and carries the
  creator's own accent over. `'auto'` keeps `colors` (light) and
  `darkColors`; `readDesign` keeps `darkColors` only with auto. Colour
  helpers take a `DesignVersion` and change one version (`inVersion`), and
  the editor's `version` state picks it: "Colours for" (`[data-design-versions]`)
  and the preview, drawn with ui's `schemeTheme(theme, version)`. `withLook`
  keeps auto and otherwise takes the look's own light or dark. Fonts are device stacks, or
  files the creator uploaded to the app's `/fonts/` (the live CSP allows
  font files from the app's origin only; `readDesign` keeps `fonts` only at
  `isFontAddress`). `serve.ts` and the share picture still
  read the raw theme.

Owner's picks (30 Nov 2026): sections open in place, one Add, Publish as a
sheet, a phone bar, creators' words on screen ("section", "Style",
"Saved", "Update your page").

- Brand is gone (#702, #865; owner's yes, 24 Dec 2026): everything it had is
  on the editor's Design tab, and `/sites/id/brand` redirects to
  `/edit?tab=design` (`?start=1` kept). The logo comes last there
  (`edit/logo-field.tsx`, `[data-design-logo]`: the site's Buildbase picture,
  `site.image`, changed through `SiteSettingButton tab="general"`, never in
  the draft). No page draws it: visitors see the Profile section's photo, or
  the initials of its name (`profile` in `lib/sharing.ts`), so its words say
  that and never promise it on the page, as the Brand screen's did. The
  tab's own Help is `GuideLink brand` (`docs/help/brand.md`, "Your brand"),
  which holds every Design choice in detail; the editing guide only points
  there, so a new Design choice is written up in brand.md and the editing
  guide is left alone.
- First run (#18): `createSite` redirects to `/edit?tab=design&start=1`,
  where `FirstLook` (`edit/first-look.tsx`, `[data-first-look]`) takes the
  setup strip's place: h2 "Make it look like yours", `[data-first-run-step]`
  "Step 2 of 2" (`/new` says "Step 1 of 2") and "Next: fill in your page",
  which shows the sections in place and drops `tab` and `start` from the
  address. Nothing has to be picked. e2e helpers that make a page expect
  `/edit\?tab=design&start=1$` and strip it to get the id; a new helper
  must too.
- Page (`edit/page.tsx`): inside the app shell, `PageEditor` with
  `heading` (h1 "Edit your page"), `help` (`GuideLink editing`), `notice`
  (`PrivacyReminder`) and `publishing` (`published`, `changes`, `paid`,
  `status` from the server).
- Top row: heading left; Help, then `[data-editor-bar]`: the save line
  (`[data-save]`, "Saving…", "Saved" or the error; viewers "You can look at
  this page, but not change it.") and Publish (`[data-open-publish]`,
  "Publish" until the first version, then "Update your page"). Below `lg`
  the bar is `max-lg:fixed` at the bottom with a Preview / Edit switch
  (`view` state hides one column with `max-lg:hidden`); the editor adds
  `max-lg:pb-24`, and the pasted notice sits above it. **One** status
  element serves both places, so e2e's `[data-save]` stays unique. "Saved"
  shows only when no save is in flight **and** no debounced change waits
  in `timers` (a quick save must not report Saved while another change is
  still waiting; e2e reloads on "Saved").
  Beside it, a screen-reader-only `role="status"` `[data-moved]` says where
  the last moved block went ("Text moved to 3 of 4."), set in `place()`, so
  Up/Down, the frame's arrows and drag all announce (#9). Scope e2e status
  checks to `[data-save]` or `[data-moved]`, never a bare
  `getByRole('status')` in the editor.
  Under the preview's heading, `role="status"` `[data-send-note]` stays
  empty (screen-reader-only) until a send is pressed on a form in the
  preview (#732): `pressedSend` on the preview box's `onClickCapture` and
  `onSubmitCapture` (they run before ui's PreviewMode guard stops the
  send) then shows "Forms send only on your live page. Nothing was sent
  from here." A click on the button's own words (`[data-edit]`) opens
  them for typing and doesn't count. Forms always drew in the preview;
  e2e/form-preview.spec.ts proves it on each screen.
  In e2e's phone project only one column shows: call the spec's
  `seePreview(page)` (clicks the bar's Preview when it's visible) before a
  `toBeVisible`, `getByRole` or click in `[data-preview-screen]`, and again
  after a reload. Anything that opens a field ("Add what it is", a part
  picked on the page, a frame's Edit, a publish fix) goes through
  `openSection(id, path)`, which switches back to the list **and** to the
  Sections tab (Design would hide the open section); a section added from
  the Add sidebar switches to Sections too.
- Columns `flex flex-col gap-6 lg:flex-row lg:items-start lg:gap-8`.
  - Left (`w-full lg:max-w-md xl:max-w-lg`): h2 "Sections", an `<ol>` of
    accordion items: `<h3><button aria-expanded aria-controls>` with the
    number, name and a chevron; the open one (`data-open`, the selected
    block, Profile on load) holds its settings in tabs Content | Style |
    More (`edit/section-settings.tsx`, #175; an ARIA tablist with arrow
    keys, only the open tab's fields drawn), and Up, Down, Duplicate,
    Remove under them in every tab (labelled
    "Move X up", "Remove X"…). Remove is immediate: `remove()` takes the
    block out of the list before the server answers and puts it back where
    it was if `removeBlock` fails, because server actions go out one at a
    time and a removal can wait behind another slow action. Its id goes
    in `removed`, so a late `change()` (a link card's fill) skips it. The
    note says "Removed
    X." with Undo (and Ctrl+Z) for 10 s, which re-adds the block with its
    props at its place, open. Profile is open on load and a restored or
    added section opens, so a test that clicks its button **closes** it:
    check `aria-expanded` instead. Then one dashed "Add a section" button.
  - Right (`flex-1 lg:sticky lg:top-4`): screen switch (on every
    editor width since #1188: on a phone or tablet the bigger screens zoom
    to fit, like on a computer), preview at phone 390, tablet 820, desktop
    1200, scrolls inside `lg:max-h-[calc(100dvh-7rem)]`. A tablet or
    computer page (`[data-preview-page]`) is laid out at that true width
    and CSS-`zoom`ed down to fit the room (`fit`, kept by a
    ResizeObserver), so the Computer button shows the page's real 1200 px
    layout: as a plain max width, the editor's ~480 px room squeezed it
    into the tablet's layout (12 Dec 2026, the owner's report). A phone's
    stays drawn at the room it has, unzoomed. Read a zoomed element's
    width with `offsetWidth` (laid out), never `getBoundingClientRect`
    (on screen, zoomed). **Sticky
    goes on the preview column, not the long settings column.** A part
    picked on the preview switches a phone back to the list.
  - Side by side (#733): the screen switch's last button, **Every screen
    side by side** (`[data-side-by-side-toggle]`, xl only through
    `useSideBySideFits`), swaps the preview for `SideBySide`
    (`edit/side-by-side.tsx`, `[data-preview-screen="all"]`): the page in
    `<PreviewMode>` once per screen at its true width, zoomed by one
    `sideBySideScale` (`lib/side-by-side.ts`) to fit, each a `figure`
    (`[data-side-screen]`) named above an inert, aria-hidden copy. Typing on
    the page and Arrange need one screen: picking one leaves it, and Arrange
    hides it until done.
  - The preview is `@levuche/ui` `<EditMode onEdit onPick readValue>`; each
    block sits in `<BlockFrame>` with `FRAME_LABELS` (add "Add a section
    below", settings "Edit", delete "Remove", which removes at once).
    Read-only users get `<PreviewMode>` and no frame handlers. The editor
    owns the block list; blocks never draw their own editor buttons.
  - **The frame adds nothing to the page's look.** `AS_ON_THE_PAGE`
    (`edit/editor-preview.tsx`) makes a framed section fill its place and
    takes the add button's room out of the gap below, so the preview's boxes
    are the page's own. `e2e/arrange.spec.ts` checks it; anything new inside
    the frame has to be positioned, not in the flow.
  - **Typing never waits for the page.** The preview is `EditorPreview`
    (`edit/editor-preview.tsx`), which draws the sections and the look from
    React's deferred copy: the key shows in its box, the page follows in
    the background. `blocksToDraw` (`lib/preview-blocks.ts`) says what
    can't wait: a section added, removed, copied or moved (the frame gives
    the keyboard back a frame later), and words typed on the page itself.
    So what the preview draws may be a moment old: a handler inside it only
    says which section and calls the editor through `actions`
    (`previewActions`), never with a `Block` it closed over, or a press
    right after typing would save old words. Every prop but `blocks` must
    stay the same object between keys (`useMemo`, `useCallback`).
  - Nothing folded or closed is drawn until it's opened: `WhileOpen`
    (`src/components/while-open.tsx`) round list items, groups and the font
    picker's lists; closed again, it keeps what was typed and isn't drawn
    again. Wrap any new fold or sheet in the panel in it. The section list
    in Add a section is mounted at its first opening. The Design tab's
    folds stay drawn on purpose: a search in the page opens the one with
    the match.
- Sheets: `Sheet` (`src/components/sheet.tsx`), a native modal `<dialog>`
  (`showModal()` on a ref), bottom sheet on a phone, centred above `sm`
  at 420 px (see Shared controls for dialogs and toasts),
  closes on Escape, Close or a backdrop tap. Never put `flex` on the
  dialog itself (it would show while closed); lay out the inner div, or use
  `open:flex` as the `side` variant and the help panel do.
  Its surface carries `z-[var(--lv-z-dialog)]`: the top layer already puts
  it over the phone's fixed tab bar (`--lv-z-sheet`), but the accessibility
  check's target-size rule ranks by z-index, and without it calls a
  sheet's bottom button "partially obscured" whenever the page behind is
  scrolled part way (it showed when Publish grew taller, with Before and
  after).
  A sheet that holds one of Buildbase's forms (`ItemEditor`) is a
  `FormSheet` (`src/components/form-sheet.tsx`), never a modal one: the SDK
  draws its lists and dialogs in `#saas-os-portal` at the end of the page,
  which a modal dialog covers and makes inert. FormSheet isn't modal, makes
  the rest of the page inert itself, and globals.css puts that element over
  it.
  - "Add a section" (`#add-section`) is a **sidebar** (owner, 1 Dec 2026:
    room for more sections, and later a small preview of each): `Sheet`
    with `side`, from `sm` up the whole height at the left (`sm:w-[25rem]`),
    on a phone a sheet nearly to the top; its title stays while the rest
    scrolls. "Paste a link" form first, then `SectionPicker`
    (`edit/section-picker.tsx`, `[data-section-picker]`): "Find a section"
    search and the "Groups" buttons (`aria-pressed`, `[data-section-group]`)
    in a sticky top, a `role="status"` count ("55 sections", "8 sections in
    Trust", "No sections match …"), then rows (`[data-section=<type>]`):
    a small drawing of the section (`[data-section-preview]` holding
    `SectionDrawing`, `[data-section-drawing=<type>]`, #705), the name and
    a line on what it's for. The drawings are data in
    `src/lib/section-drawings.ts`: a few marks (bar, box, dot, ring, line,
    shape; `ink` for what the section is about, `soft` for the rest) on a
    32 by 24 board, drawn in `currentColor` so they follow light and dark.
    **A new section needs its drawing there**: `section-drawings.test.ts`
    fails when a listed section (selling included) has
    none, when two are alike or when a mark leaves the board, so a ui bump
    that adds a section fails until it's drawn. Look at a new one before
    committing: render the marks to a PNG with `sharp` (it's in
    `node_modules`) at 1.5 times, on a light and a dark tile. With All and no
    search the list is headed by group (h3). A button's name is its name and
    line ("Text Paragraphs and lists, …"), so e2e clicks
    `[data-section=…]`. A pick adds at the end and opens it. The frame's
    "Add a section below" opens the same sidebar with `addingAfter` set
    (`[data-add-after]` "It goes below Profile.") and selects that section,
    so a pick or a pasted link lands below it. The picker remounts on each
    opening (`key`), so the search starts empty.
  - **No section packs** (owner, 27 Dec 2026: "Remove them", in place of
    #196, #660 and #667): every section in ui's paid packs that Levuche
    offers is in `EDITOR_BLOCKS` or `LINK_BLOCKS`, free, and the screens for
    buying a pack are gone. Don't bring back locks, prices or "coming soon"
    rows. `notOffered(type)` (src/lib/section-menu.ts) is a ui section
    in a paid pack that's in neither list, today only Reviews (no free
    review service allows it): never listed, and Publish holds back an old
    draft that has one (`not-offered`). `src/lib/packs.ts` keeps the packs'
    names only because Buildbase may still send an event about one.
    Top picks, Events and Locked
    link joined on 23 Dec 2026: Top picks is in ui's `selling` group but
    sells nothing, so `sellingSections` skips a section in that group that
    `isEditorBlock` offers; Events' `data` is typed by the creator, and
    `ASKED_HERE` (blocks.ts) makes it needed. Action card and Event card
    joined on 24 Dec 2026 (#1187), from ui's core pack: they sell nothing
    here (not in `takesProduct`), so `ASKED_HERE` asks for an Action card's
    link and an Event card's title and start. An Event card's "In 4 months"
    and "Ended" wait for a script, so a live page never shows them, and a
    past event stays until its creator takes it off. Pricing table stays
    out, for the selling plan. A Locked link's `code` is in
    the panel (`SERVER_ONLY`) but `readyProps` never gives it, nor the link
    behind it, to a page (docs/SITES.md "Locked links"). Discount code, Tile
    gallery, Video tile and Audio player draw their Copy and play buttons
    `hidden` until a script runs, with the browser's own player in their
    place, so `noScriptProblems` (src/test/no-script.ts) skips an element
    with `hidden`. Gates fixtures and e2e use Reviews (`review-summary`) as the still-paid
    section.
    Media kit with nothing set draws nothing, so the no-script test lets
    it draw nothing for its least settings (`EMPTY_DRAWS_NOTHING`).
    GitHub profile is the first live-data section the app reads itself
    (#1014, `READ_BLOCKS` in src/lib/blocks.ts): its `profile` link is ui's
    `forApp` setting, which `editable` keeps in the panel (and agents'
    schema) for a source in `APP_READ_SOURCES` but `readyProps` never
    passes to the page (ui would put it on the HTML). The server reads
    GitHub's public API (src/lib/github-profile.ts; 60 reads an hour per
    address without a key, and Workers share addresses, so the Worker
    secret `GITHUB_TOKEN` raises it to 5,000; the key goes to
    `api.github.com` only, `headers` in `FetchOptions` never follow a
    redirect to another host; a refusal is told apart as no profile (404)
    or GitHub's limit (403, 429), and logged with its status) through
    `POST /api/sites/<id>/read-section`
    (`readSectionInto`, `app:site:edit`, `linkReadsUsedUp`), keeps
    the avatar in R2 and stores `data` and `updatedAt` on the section;
    `appOwnedSettings` makes every save, preset and component link keep
    or drop them, and agents can't send them. The page shows them only
    while their login is the link's (`githubProfileShown`), else Publish
    asks for "Read the profile again" (`NOT_READ_YET`). A pasted
    github.com/name offers it first and reads it at once.
    The live sections (#253: `latest-videos`, `latest-posts`,
    `podcast-episodes`, `repo-card`, `repo-list`, `package-stats`,
    `contribution-graph`, `live-status`) work the same way through the same route. `LIVE_SECTIONS` (live-sections.ts) has
    each one's link setting, words, button and refresh time; `data` is
    `{ of, via?, shown }` with times as times, which `drawnLive` writes in
    the page's language (`withDates` in page-blocks.tsx). A new one goes in
    `LIVE_SECTIONS`, `readLive` and `e2e/live-sections.ts` (the render
    check's page). Live pages refresh by themselves: docs/SITES.md "Live
    sections".
  - Publish (`#publish-page`, "Publish your page" / "Update your page"),
    first that applies: paused; fixes from `blockProblems` on the blocks as
    they are now, each with "Fix x" that opens the section; not bought →
    "Buy your page" link to `/publish`; nothing changed → says so; else a
    form posting `publishSite` with "What changed? (optional)", disabled
    while a save is pending. It lands on `/publish?done=published-N`.
- The collection (`collection`, C8 of the clone test): items are typed
  by hand for now. Each item's and the closing row's `sell` (a product)
  isn't on the panel, since the sale card picks it; a save keeps it, and
  `sellsProduct` counts a collection with one as selling (B4, any depth,
  `selling/product-link.ts`). `collection.test.ts` checks both.
- Section help (#470): an open section's panel ends with "Help with this
  section" (`SectionHelp` in `page-editor.tsx`, `data-section-help`), its
  page in levuche.com's gallery in a new tab (`sectionHelpHref`,
  `src/lib/section-help.ts`). `GALLERY_PAGES` there mirrors the website's
  `GALLERY`; `section-help.test.ts` fails for an offered section with no
  page, so add the website page first. Its `aria-label` starts with the
  visible words, or axe's label-content-name-mismatch fails the editor e2e.
- Taking a section out of Add a section (#1178): offered and drawn are
  separate. Move the type from `EDITOR_BLOCKS` or `LINK_BLOCKS` into
  `RETIRED_BLOCKS` with its label, never just delete it. `blockPanel` (and
  so `readyProps`, the live page and the editor's panel) goes by
  `isSavedBlock`, offered or retired, while adding (Add a section, Paste,
  `add_section`) still goes by `isEditorBlock`. A type with neither is left
  off every live page that has it, without a word.
  `retired-sections.test.ts` keeps `EVER_SAVED`, every type ever saved, and
  fails when one loses its panel; add a new type there when it's first
  offered. ui must keep drawing a retired type too.
- **An amount's digits come from `minorDigits` in `src/lib/currency.ts`**
  (#1216), never from `Intl`: `Intl` shows COP, HUF and IDR with no
  decimals, Stripe charges them in hundredths. `formatPrice`, `priceValue`,
  the amount box and tip presets all use it, and `currency.test.ts` holds it
  to `@levuche/ui`'s table for every currency Buildbase prices in.
  Buildbase's own product form still reads those three with `Intl` (SDK
  1.21.0), so a price typed there can be saved a hundred times too small.
- Blocks offered: `EDITOR_BLOCKS` in `src/lib/blocks.ts` (46 on 18 Dec
  2026, #1193; count the list, not this number; in panel order; Contact form, Newsletter sign-up and Local time joined in #513) are the "Add a section" sidebar. `src/lib/section-menu.ts` gives
  each its line (`HINTS`, creators' words) and group (ui's registry
  `group`, named in `SECTION_GROUPS`: Profile, Links, Offers, Pictures and
  video, Text, Trust, Contact, Places and codes), and `findSections` (word
  starts, names first, `searchWords` from help). Only blocks that draw the
  same on a live page, which runs no script: `section-menu.test.ts` fails
  for one that is `client`, needs fetched data or a form, or has a needed
  setting the panel can't show. A `client` block passes only when listed
  in its `CLIENT_WITHOUT_SCRIPT` and without ui's `needsScript` (Local
  time: its place with no script, the clock once hydrated). `no-script-sections.test.ts` (#254) draws
  every block the editor can add (`OFFERED_BLOCKS`: Add, Paste and
  agents) with `renderToStaticMarkup`, with its least settings, every
  setting, and each choice and toggle in turn (samples after ui's
  `e2e/setting-samples.ts`), and fails when a press isn't an `<a>` with a
  real address (`https`, `mailto:`, `tel:`, `sms:`, a site path, `#id`, or
  `data:` with `download`) or anything needs a script (`<button>`,
  `<dialog>`, `<form>`, `<iframe>`, `<script>`, `<textarea>`, `<input>`,
  `<select>`, `role="button"`, `data-action` off a link, ui's button look
  on a `<span>`). Three things pass or fail as in ui's own check since ui
  0.17.0 (ui#149): a `<summary>` passes however it is drawn, a tick box
  marked `data-css-switch` passes, and a `<video>` or `<audio>` needs
  `controls`. The checker is `src/test/no-script.ts`. Its `KNOWN` list
  holds the sections ui still draws with a script, each with its ui issue
  and the problems it may show: Profile's pause button (ui#158), the
  Message button's hidden link and editable message (ui#148), and Booking
  page and Tickets pop-ups (ui#146). A third test fails once ui fixes one,
  so it comes off the list and is held to every rule again. Selling cards
  (booking, membership) link to `href` while `sell` waits on #28.
  Selling sections (#186): `SELLING_CHOICES` (Featured product,
  `featured-pack`, and Product in a list, `pack-row`, #357, named by
  `CREATOR_SELLING_WORDS.section.row`) are listed only when `sellingVisible(site, env)` is
  true (`SELLING=on` and the page in the selling pilot); the page passes
  `selling` to `PageEditor` and on to `SectionPicker`, which uses
  `sectionChoices`/`shownGroups`/`findSections` with `{ selling }`. They
  can be added (#188: `canAdd` takes `isSellingBlock`, and `addBlock`
  allows one where `sellingVisible`); none carries `soon` any more. Their
  name, line ("One product with a Buy button", PackLockFlow) and group
  label come from `src/lib/selling-copy.ts` (below). The kill switch never
  hides them; it only stops orders.
  Booking (`booking-card`, #369) is not in `SELLING_BLOCKS`: it is a free
  card with a link that sells once a `call` is picked
  (`LINK_OR_SELL_BLOCKS`). Ask `sellsHere(block)`, not `isSellingBlock(type)`,
  wherever the section's props are at hand, and `takesProduct(type)` for "can a
  product be picked here". `CallPanel` shows its picker above the settings,
  and nothing when there's no call to pick or make; `panelSettings` hides the
  price, length and link the call brings. `new-call.tsx` is the first step of
  New call: the creator picks the time zone, then `ItemEditor` opens on the
  draft made with `newCallTimes`.
  Service (`service-card`, #348, `CREATOR_SELLING_WORDS.section.service`)
  takes only a `service` item that `readService` can read. The editor
  draws its packages through `PRODUCT_SERVICE_SHOWN` (kept by
  `page-overlays.ts`), and its sale card lists every package, the delivery
  time and the questions. Buildbase's product form shows neither deposit
  nor questions, so the product sheet has its own panel for both
  (`service-setup.tsx`, `src/lib/selling/service-draft.ts`), which also
  gives the item the `manual` benefit an order needs to be marked
  delivered. "New service" shows only where Buildbase has the type.
  Membership (`pricing-table`, #346) has a form of its own,
  `selling/membership-form.tsx`, since Buildbase's has no tiers with two
  periods: tiers, perks, trial, welcome message, invite link. "New
  membership" shows only where Buildbase has the type. The editor draws its
  tiers through `PRODUCT_MEMBERSHIP_SHOWN`.
  A service whose packages differ in price reads "From" its least
  everywhere a creator sees its price: the section's list and sale card
  (`productPriceWords`), the Products table (`productRows`) and Publish's
  "Selling on this page" (`checkSection` in `gates.ts`), as a shipped
  product's sizes do. A new place that shows a product's price does the
  same. Found on dev (24 Dec 2026): the table and Publish said the first
  package's price alone.
  A section's list offers only products that are on sale, never a draft.
  So its empty state (`saleCard.noProducts`) says a draft shows once it's
  published in Selling, under Products, and a draft's sheet says "Publish
  it first, then add a … section" (`notOnPageWords` in `product-rows.ts`,
  `sheet.notOnPageDraft`). Before that the sheet sent a draft's creator to
  the section and the section's empty list sent them to Start selling,
  and neither said to publish.
  Tip jar (`tip-jar`, #361, `CREATOR_SELLING_WORDS.section.tip`) is the
  third selling section. Its picker takes only items of type `tip`
  (`SECTION_ITEM_TYPES`), and only with a pay-what-you-want price
  (`BUYER_CHOOSES_TYPES`: a tip has no fixed price). Its preset
  `amounts` (minor units, `src/lib/selling/tips.ts`) must fit the
  product's least and most. Creators type them as fans read them (#1280):
  the editor's `MoneyFields` context (`src/components/settings/money.tsx`,
  given by `moneyFor` in `page-editor.tsx` with the picked product's
  currency) makes `ListControl` draw each one as a `MoneyControl` that
  shows `presetTyped` ("3", "2.50", "500" for jpy) and saves
  `presetFromTyped` in minor units, with the app's help in place of ui's
  "In cents" line; agents still send minor units: the gate `tip-amounts` ("Needs a fix") and
  the sale card's `missing: 'tip-amounts'` both use `presetsFit`. In the
  editor the jar is drawn with `PRODUCT_CURRENCY_SHOWN` (injected by
  `editor-preview.tsx`, kept by `page-overlays.ts`), so ui's `TipJar` shows
  its amount form with no Buy link. Products gets a "New tip" button only
  where the page's sections take a tip, and a "New free download"
  (`data-products-new-free`) only where Buildbase has the `free-download`
  type: an item's type never changes, so the product sheet hands
  Buildbase's `ItemEditor` the type through `formTypeOf`
  (`src/lib/selling/download-files.ts`), which offers a download only fixed
  or pay what you want and a free download only free (a mode the item
  already has stays, so its price still shows). A price its type can't
  take (`crossedPrice`: a download made free before free downloads had
  their own type) gets the sheet's `crossed` line; otherwise `kind` says
  which kind it is, a tip included (`productKind`, #1280), and "On your
  page" names only the sections that take that kind (`notOnPage.download`,
  `.free`, `.tip`). Buildbase's form leaves a free download's per-buyer
  limit empty, so the sheet saves a free download with none once more
  with `perBuyerLimit: 1` after each create or save (`withFreeLimit`,
  `useSaveItem`; docs/SELLING.md, #1279); one made before gets it on its
  next Save. The table shows only loading rows before its first answer:
  `TablePagination loading` hides "No products" under them (#1280), and a
  list that hasn't started loading yet is a wait too (`productsWaiting`):
  Buildbase's hooks aren't `loading` while their session loads. Selling > Orders shows a fan's
  private tip message (`tip_messages`, `tipMessageStore`) in the order
  sheet (`data-order-message`) only while the order is `paid`
  (`tipMessagesShown`); refunded and disputed orders hide it.
  Selling > Members (#386, `members/page.tsx`) lists Buildbase's
  subscriptions (`readAllMembers`, `memberRow`), with the tier's name from
  the page's own presses. Buildbase's `SellerSubscriptions` can't end one,
  so the table is ours; End calls `SalesApi.cancelSubscription`.
  Selling > Requests (#395, `requests/page.tsx`, `requests/[orderId]`) lists
  custom work (`requestOf`: Buildbase's sale joined with `service_orders`)
  in six groups. One request is a page of its own, not a sheet, with the
  answers as plain text and `RequestWork`'s forms, which post to
  `/api/sites/<id>/requests/<order id>` (`handleRequestAction`: agents 403,
  then `sell`, then this page's order). A new action goes in
  `REQUEST_ACTIONS`, whose tests post each one as an agent and an editor.
  On a page, a selling section (`SELLING_BLOCKS`, `isSellingBlock`) has a
  panel without what comes with its product (`PRODUCT_SETTINGS`: price,
  old price, saving line, checkout elsewhere). At its top, `SellingPanel`
  (`selling-panel.tsx`, #1280) reads the product list and the sale card in
  one server action, `readSellingPanel`, side by side: two server actions
  from one page run one after the other, so reading them apart showed
  "Getting your products…" twice for about ten seconds and the sale card's
  line stayed under the picker. One loading line (`data-product-picker=
"loading"`) shows until both are in; after a new pick the card reads its
  own (`readSaleCard`, "Checking this product…"). `ProductPicker`
  (`product-picker.tsx`, `data-product-picker`: owners-pick,
  cant-check with Try again, none with Start selling, list) lists the
  page's own products from Buildbase (`listProducts`/`productsFor`, reading
  `workspaces.items.list` through `SellingSources.items`, filtered by
  `pageProducts` in `src/lib/selling/products.ts`: this workspace's,
  of a type in `SECTION_ITEM_TYPES`, with a price mode the section takes
  in `SECTION_PRICE_MODES`: Featured product and Product in a list a
  fixed price above 0 or pay what you want, Free download (`lead-magnet`,
  #365) only a free price, and never a free item limited to some
  countries, `pickRefusal`). A free product is its own Buildbase type,
  `free-download` (`FREE_DOWNLOAD_TYPE`, priced free only, no buyer-country
  list, since the `download` type keeps one and Buildbase refuses a free
  claim under it); a Free download takes `free-download` and still
  `download`. A picked product the list can't offer (a
  draft an agent picked with `pick_product`, or one off sale) still shows
  as a disabled option, by its name and why (`data-product-unlisted`,
  `picker.unlisted`: "… · a draft, not on sale"): `productsFor` (in
  `readSellingPanel`, and `listProducts`) takes the picked id and, only
  when the list can't offer it, reads that one item as its seller (`buildbaseSellerItems`
  `get`, `unlistedProduct`), and falls back to "A product that isn't on
  sale" when the read fails. It used to show the bare word "Product"
  (#1039). On Publish the same case is the `product-gone` line, worded to
  be true for a product never put on sale too ("isn't on sale. Publish it
  in Selling, under Products, or pick another"), not "any more". A Free download's card says "Free. No fee."
  (`SaleSplit` `split.free`), links the Seller terms at `#free` and has
  no payout line; the Products table counts its claims as "people
  claimed", never subscribers. Picking
  one runs `pickProduct` in the block's save queue: owner and admins only
  (`siteAction('sell')` plus `SITE_EDIT`; the page passes `canSell`, an
  editor reads who picks), the item read again from Buildbase, `sell`
  written with `updateBlockIf`, the product's title filled in only when
  the section has none, and its summary as the line under it (`detail`)
  the same way (`wordsFromProduct`, #1038; the agent's `pick_product`
  too). They are the section's own words from then on: a later change to
  the product's summary doesn't reach a section that already has a line,
  and a section picked before this has none until the product is picked
  again or a line is typed. Every creator save keeps the stored `sell` and
  `sellLabels`, whatever the browser sent (`keepAppOwned` after
  `savedProps`). The section list shows its `saleNote` ("Not on sale
  yet", "· added by your assistant" for ids in `addedByAgents`,
  `data-sale-note`) until a product is picked, and `pageBlocks` draws it
  only in the editor, with the picked product's price
  (`PRODUCT_PRICE_SHOWN`, locked) or "Not on sale yet", and on a live page
  while on sale. `PagePreview` (Home, Publish, Brand) draws every selling
  section too (`pageBlocks(…, { preview: true, sales })`, #1280): before,
  a page of a profile and selling sections previewed as the profile alone.
  Home and Publish pass the live version's pinned presses
  (`previewSales`), so those read at their prices; the rest "Not on sale
  yet". Preview links leave them out until on sale.
  Under the picker, `SaleCard` (`sale-card.tsx`, keyed by the picked item,
  `data-sale-card`: loading, missing, ready, confirmed, stale) is the sale
  card (#189, SaleCardFlow version B, the owner's pick): `readSaleCard`
  (`siteAction('sell')`) runs `loadSaleCard` (`src/lib/selling/
sale-card-load.ts`: the item, fee rule and terms version in effect read
  together, the card from `cardOf`, which follows the variant's price now
  after a price change, the split from `feeSplitForNow` with
  `stripeEstimateFor`, the state from `latestConfirmation`; the split's
  currency is the sold price's, so `SaleSplit` prints it with that
  currency's decimals, `sale-card-load.test.ts`). Kit 0.6.0's `feeSplit`
  can't replace `feeSplitForNow` as it is: kit's `FeeRule` has no cap,
  Buildbase's rule has `maximum`, and the only mapping so far
  (`kitFeeRule`) answers null for a capped rule, which here would be
  `no-fees` (no card, no Put on sale). It waits on a decision (kit gains a
  cap, or caps are refused). It draws
  `SaleSplit` from `@levuche/ui` (for pay what you want, #357, the price
  in words, then a split at the least and one at the suggested amount,
  `saleCard.atLeast`/`atSuggested`; `src/lib/selling/price-terms.ts`
  works out the terms; `PAY_WHAT_YOU_WANT`, on since the buy page's
  amount box, Levuche/ui#190, takes such prices out of the picker and the
  card everywhere at once when off; the buyer preview shows the box too),
  the download facts, the small print with
  the Creator rules link (the Seller terms at the section for the card's
  type, `sellerTermsHref` in `decisions.ts`: `/seller-terms#downloads` for
  a download, the top of the page for a type levuche.com has no section
  for; add a type to `SELLER_TERMS_SECTIONS` only once the website's
  `SELLER_TERMS_ANCHORS` has it), an unticked "I confirm
  the above" box and Put on sale (Confirm new price when stale), disabled
  until the box is ticked. The press posts `{ blockId, confirmed: true,
shown }` to `POST /api/sites/[workspaceId]/sale-card`: an agent gets
  403 first (`refuseAgentRequest`), then `allows('sell')`, `sellingVisible`,
  `readShown`; the card is worked out again and a press that doesn't
  `pressHolds` gets 409 with the card as it is now; otherwise one
  `sale_confirmations` row (`recordSaleConfirmation`, the dashboard's
  Actor). Its words are `saleCard.press` and `saleCard.missing`.
  A sold price can't change in place: Buildbase retires it and adds a new
  one, with a new id (#1444). The card follows the new price (`cardOf`),
  but the publish checks (`checkSection`) and the buy page (`buyState`)
  go by the price id the section's `sell` names. So the press moves the
  section first (`sellFollowing` in `sale-card.ts`: same product and
  option, the card's price; `updateBlockIf` through `savePart`, which
  needs `SITE_EDIT`), then records the press, and answers `moved`
  (`{ sell, updatedAt }`). `SaleCard` hands it to `onPutOnSale`, and the
  editor's `putOnSale` takes the `sell` and the saved time as `pick`
  does, so the section's next save isn't refused. A card whose section
  still names a retired price reads `stale` even when the latest press
  matches it (`saleCardState(latest, card, sell)`), so the card never
  says "Goes on sale when you publish" while Publish still asks to
  confirm. Anything new that reads a section's price goes by `sell`, and
  anything new that changes which price a product sells at must leave
  the section a press that moves it. `sale-card.test.ts`,
  `sale-card-load.test.ts` and `e2e/selling.spec.ts` hold this.
  Under the payout line, See what buyers see (`data-sale-card-buyers`)
  opens `/sites/[workspaceId]/buyers/[blockId]` (`sellingPaths().buyers`;
  the Publish screen's selling list links there too for `sell`): owner
  and admins only (`allows('sell')` and `sellingVisible`, else 404). It
  reads the draft's section, `loadSaleCard` again and the item for buyers
  (`readItemForBuyers` in `src/lib/selling.ts`: seller name and refund
  words, from public items.get), and `BuyerPreview`
  (`src/components/buyer-preview.tsx`) draws four steps with the live
  page's own pieces: the section through `pageBlocks` with its sale
  (inert), `BuyView` in a disabled fieldset, a grey frame standing for
  Stripe's page, and ui's `OrderSummary`; then What you get, the card's
  split. Policy links and the seller's name are worked out as the buy page
  does (`src/lib/selling/buyer-preview.ts`). Nothing in it sells. Words:
  `buyerPreview`.
  Page states (C14): every section's "Show after a visitor action"
  (`showWhen`, in `LOOK_NAMES`, on the More tab) and a form's "Then turn on
  a state" (`setsState`). The editor draws every section; the section list
  says when one shows (`stateNote` in `src/lib/page-states.ts`,
  `data-state-note`: "Shows only once “answered” is on"). Only
  `pageBlocks({ forVisitors })` leaves sections out, by its `states`.
  When a section waits for a state, the Preview header has a "Show as"
  select (`data-preview-state`, `stateViews` and `showsInView` in
  `src/lib/page-states.ts`): Every section (the default), A new visitor,
  Once “x” is on for each state, and Every state on when there are two or
  more. It only filters the preview, kept in editor state, never saved;
  arranging shows every section whatever is picked.
  Left out for now: players and embeds (dead on live pages), forms,
  `client` blocks, feeds and products. `LINK_BLOCKS` (players, calendar, tickets, booking page)
  are added only from a pasted link; `OFFERED_BLOCKS` is both, and is what
  `isEditorBlock`, `blockPanel`, the save actions and `pageBlocks` accept.
  A new offered block needs a `LABELS` name, a `HINTS` line and a
  `PLAIN_BLOCKS` component in `src/components/page-blocks.tsx` (drawn with
  readyProps as they are). The settings panel is
  generated from ui's registry (`blockInfo`, `LOOK_SETTINGS`); a new ui prop
  shows up by itself. `NOT_YET` (in `blocks.ts`) leaves out settings ui has
  that Levuche doesn't fill in yet, and `NOT_YET_WORDS` rewords a choice
  that would promise them: the social card's `postLimit` and `postRatio`,
  and "Large, with your pictures", until #5 fetches posts (#260).
  `blockProblems` asks a social card for a username its platform can make
  a link from, or an address of its own (`socialCardProblem`; Discord and
  Spotify always need the address). Fields carry `data-setting` paths;
  `src/lib/edit-paths.ts` reads and sets values by path, so a part picked on
  the page focuses its field.
- The Products table's Sold column sums every row Buildbase answers
  (`soldByItem`), never the SDK's `bestSellersOf`, which keeps five.
  Buildbase names ten variants at most: past that, a product it leaves out
  reads "–", not 0.
- Settings controls (#174, milestone "Compact settings", plan in #173):
  `src/components/settings-fields.tsx` only picks a control per field
  type (`SettingControl`) and keeps the exports (`SettingsFields`,
  `PictureUploads`, `PictureUpload`, `UploadPicture`). Each type has its
  own file in `src/components/settings/` (text, long-text, date-time,
  number, toggle, choice, picture, list, group), all drawn with
  `FieldRow` from `settings/parts.tsx`: the label beside the control once
  the panel is 20rem wide (`@container` on the `SettingsFields` root,
  label column 7.5rem), above it when narrower or for `layout="stacked"`
  (long words). Help sits under the row: always shown for a needed field,
  otherwise behind a 32px Help toggle (`data-help`, `aria-pressed`, not
  `aria-expanded`, which tests use to find a section's own button;
  `aria-label="Help"`,
  not "About X", so `getByLabel('Title')` still finds only the box; the
  picked-part focus skips `button[data-help]`). The control names the help
  in `aria-describedby` even while it's hidden. Long text starts two lines
  tall and grows (`field-sizing-content`, up to `max-h-64`). Saved values
  must not change in this work. Add a new field type as a new file plus
  one `case`.
- Which tab a setting is on: `settingPanel(field)` in
  `src/lib/setting-panels.ts` (ui's `panel` hint first, shipped in ui
  0.12.0; then name lists; then type: colour, number and optional choices
  are Style, the rest Content; screen-reader words, link behaviour and
  `hideOn` are More). The shared look goes on Style (Hide on on More) with
  the unset choice "As the section has it". Card style (`surface`, ui
  0.15.0) is a group on Style: fill, own colour over the accent, words
  and a shadow in that colour; ui keeps the words readable. Badge (`tag`,
  ui after 0.15.0) is a group on Style too: words, colour, style, where
  (above, inside a corner, across the edge), corner, tilt and a hide-after
  date. Live status (`presence`, ui after 0.15.0, C9) is a group on Style
  too: by hand or from opening hours (a list inside the group, up to 14
  stretches, with a time zone), what shows outside them, dot or dot with
  words, on the picture or the card, corner and overlap. It's `presence`,
  not `status`, because some sections have a `status` of their own. A new
  look key goes in both `LOOK_NAMES` (`src/lib/blocks.ts`) and `LOOK_KEYS`
  (`src/components/page-blocks.tsx`). `settingsProblems` names a group's
  part that doesn't fit (a tilt of 45, a colour like `red; x`), since reading a group
  drops it without a word. Empty tabs aren't drawn and a
  one-tab section draws no tabs (Space has no Content). The editor keeps
  the open tab per section (`panels` state); `openSection(id, path)` sets
  it from `panelOfPath(type, path)` before the focus effect runs, so a
  part picked on the page lands on its field. `setting-panels.test.ts`
  checks every offered section; a new setting that lands on the wrong tab
  goes in one of the name lists there.
- Highlighted words (`highlight`, ui's `HIGHLIGHT_SETTING`, C15) is a plain
  text field on Content, beside the title, on every section ui gives it
  (offered now: profile, section heading, text, link, featured link,
  booking and membership cards). The page editor's `readValue` gives the
  title as saved, so typing a title in place starts from its `*` marks even
  where the page draws them as italics. Nothing else in the app reads it.
- Link icons and markers (C16) are plain ui settings the panel draws like
  any other: `marker` (a choice, "At the end") on link list, link card and
  featured link; `iconColor` on a link list and its rows, `color` in a
  card's icon media and `verifiedColor` on the profile, all colours under
  Style; and a list row's `emoji` ("Icon"). On the page, a row's emoji
  takes the place of the icon `withIcons` gives every row in
  `page-blocks.tsx`, so a creator's emoji always shows. Nothing else in the
  app reads them (`src/lib/link-markers.test.ts`).
- How a single choice is drawn: `choiceControl(field)` in
  `src/lib/choice-control.ts` (#176; tested over every section's
  choices). Swatches for `tone`, `nameColor`, `titleColor`; small drawings
  (`settings/option-icons.tsx`) for `align`, `radius`, `shadow`,
  `avatarShape`, `ratio`, `postRatio`, `buttonVariant`; buttons with names
  for up to 4 options of at most 14 characters (30 together); else the
  browser's `<select>`. `multiple` stays checkboxes (#177). ui's `tiles`
  hint draws a row even where no drawing exists, so a row of names can be
  long (a background's Kind and Pattern): a button with a name is never
  narrower than its words, and the row wraps onto a second line rather
  than squeezing them over each other. All rows are
  `Segments` (`settings/segments.tsx`): `role="radiogroup"` named by the
  row's label (`getByRole('radiogroup', { name: 'Size', exact: true })`),
  one tab stop, arrows and Home/End move and pick. A choice with no
  default starts with **Auto** (tooltip: the `unsetLabel`), which removes
  the key. Swatches use the creator's colours: the editor gives its theme
  through `SwatchThemeProvider`, and `InPageColours` puts only the
  `--site-*` colours around them (`data-site`, `display: contents`).
- On/off and several-at-once (#177): a toggle is a `role="switch"`
  button at the row's end (`FieldRow layout="end"`; its `<label>` switches
  it too; find it with `getByRole('switch', { name })`). A `multiple`
  choice is chips: `aria-pressed` buttons in a `role="group"` named by
  the row (Hide on has phone, tablet and computer icons). No checkbox is
  left in a section's settings.
- Settings that show only once another is set: `fieldShows` and
  `dependsOn` in `src/lib/field-shows.ts`. ui's `when` hint (0.12.0) wins:
  `{ field, is: [values] }` or `{ field, filled: true }`, with a field left
  out read as its default (the download button is on until turned off);
  `is` is a list, not one value. The table covers settings ui has no hint
  for yet. `../name` (beside the group) isn't followed yet, so such a
  setting always shows. Covered: the tick's words with the tick, a turn's speed with
  words to turn, Paid and nofollow with a link, the featured label, the
  download words, a picture's words with a picture, map style and caption
  with the map, the email subject with email. A setting shows only while
  the one it depends on shows too (it follows the chain), because ui's
  `when` names only the nearest setting: a background's Grain size and
  Drift hang on `pattern`, which keeps its value after Kind moves to
  Video, so without the chain they stayed in sight. A hidden one keeps its
  value and is drawn as an empty `data-setting` with `data-shows-with`, so
  a part picked for it focuses the setting it waits on. The tick's words
  sit on Content, under the tick, not on More.
- Numbers and colours (#178): a number with `min` and `max` is a slider
  with a small "Exact value" box beside it, kept in step (`slides` in
  `src/lib/number-slider.ts`; latitude and longitude stay boxes). The
  field's label names the slider (`getByRole('slider', { name })`). A
  colour is a swatch button ("Choose a colour") and the code box, which
  the label names, so `getByLabel` still fills a code. The swatch opens a
  native `popover` (`role="dialog"`, "Colours for …") with the page's
  accent, band, text, links and background (read from the swatches'
  computed colour and saved as a hex code), the browser's picker, and
  "Use the page's colour" (or "Use the default") to unset. Escape closes
  it and focus stays on the swatch. A code isSafeColor can't read says so
  under the row once the box is left; it is still saved as typed.
- Pictures (#179): one row, `PictureControl` in `settings/picture.tsx`: a
  48px thumbnail (a dashed tile when unset, a picture icon "Can't show
  this picture" when it won't load), Upload or Replace (the file box drawn
  as a button, named "Upload profile picture"), Remove, and "Use an
  address" (`aria-pressed`, not `aria-expanded`), which shows the address
  box, labelled "<label> address" so `getByLabel(/^Profile picture/)`
  still reads the value. It starts open for an address not uploaded here.
  A file dropped on `[data-picture-row]` uploads too. The status line is
  the shared `usePictureUpload`/`UploadStatus`, which the Design tab's
  `PictureUpload` uses as well. A part picked on the page focuses the first
  shown control of its setting (hidden ones are skipped), so a picture
  with no address gets its upload button.
- Lists (#180): `settings/list.tsx` draws each item as a native
  `<details>` in `[data-list-item="i"]`: a drag handle
  (`[data-drag-handle]`, pointer and touch, `aria-hidden` since Up and
  Down do the same), the item's title and a quiet second line
  (`listItemSummary` in `src/lib/list-summary.ts`: first words, else its
  address or choice, else "Link 2"), and a chevron. One item is open at a
  time (`open` state; the summary's click is handled, not native). The open
  item has Move up, Move down, Copy and Remove (named "Move link 3 up",
  "Remove link 3"); a sr-only `[data-list-said]` status says where an item
  went. Add and Copy open the new item and focus its first box. An item's
  settings are drawn only once it's open (`WhileOpen`), so the editor can't
  find a folded one's box: `openSection` also gives the picked path to
  `AskedSetting` (`settings/asked.ts`), and each list and group around it
  opens itself in the same drawing (`askedItem`, `askedInside` in
  `edit-paths.ts`), so `links.2.href` lands in its item. Don't put
  `aria-expanded` on anything inside a section's settings: e2e finds the
  section's own button by it. Plain lists (`of`) stay one box a line with
  a Remove icon.
- Groups (#181): `settings/group.tsx` folds a group (Save contact's card)
  to one `<details>` row: its label and `groupSummary` ("Asha Rao · 2 more
  set", or "Not set"), with its fields in a `role="group"` under it. An
  empty group still unsets the key. It opens for a picked setting as a list
  does, and the focus effect picks the first shown control, so picking the
  whole card (`contact`) opens it on Name. When the
  shared look's Background group is offered, its Kind can be a choice of
  tiles with `fieldShows` hiding the other kinds' fields, inside this row.
- List layouts in the panel (#642): **Layout** is four drawings
  (`itemLayout` in `option-icons.tsx`) and the three counts are rows of
  numbers, all in Style; ui's `when` hides the counts for the stack and the
  swipe choices elsewhere. e2e: editor-panels "a list section's items…".
  Help: docs/help/editing.md "Lay out the items inside a section". The app
  is on the tagged ui `v0.19.0`, not `#dev`.
- Collection takes the same layouts from ui 0.20.0 (#650): its old
  **List**, **Grid** and **Row to scroll** with **Items to a row** are
  gone, and `withItemLayout` turns a saved `layout` and `columns` into the
  shared settings (test in `src/lib/collection.test.ts`). Pricing table
  and Event list take them too, but the editor doesn't offer those
  sections yet. Link list and Tech stack don't (Levuche/ui#284).
- ui's hints (Levuche/ui#133, #182): `fieldShows` follows a field's
  `when` first: `is` is a list of values, compared with the setting's
  value or its default; otherwise the setting must be filled and not
  false. A `when` naming `../x` (a group's neighbour) isn't followed, so
  that field always shows. `choiceControl` maps ui's `control`: tiles to
  icons (a tile with no drawing in `option-icons.tsx` shows its name;
  `hasOptionIcon` says which), menu to select, chips to segments for a
  single choice; an unknown hint falls back to the editor's own rule.
- Phone (#182): a FieldRow puts its label beside the box only from a
  22.5rem container, so at 360px every label sits above. The tabs stick
  to the window's top (`bg-lv-surface` strip, `-mx-4` to cover the
  section's padding) and the tab panel's `[&_*]:scroll-mt-20` keeps a
  focused setting clear of them. The colour popover opens above its swatch
  when there's no room under it, and scrolls inside when the screen is
  short. editor-panels.spec checks 360px with no sideways scroll and axe
  on each tab.
- Saving: debounce 700 ms per block, `beforeunload` warning while pending,
  actions return `EditResult`. Limits: 60 blocks a page, 20,000 chars a
  block.
- Coming back (`edit/fresh-editor.tsx`): Next.js draws a page again from
  its router cache on Back and Forward, with the props it had when it was
  read; the edit actions don't `revalidatePath` (they run on every typing
  pause), so that copy has the old sections, and a removed one shows again
  until a reload. `page.tsx` passes `FreshEditor` a new `rendered` id each
  server render; a render this tab already showed is that copy, so it calls
  `router.refresh()` once and remounts the editor (`key`) from the new
  render; the old copy is `inert` and `aria-busy` until then, so a press on
  it (Design, typing) isn't lost to the remount. Every render id is
  recorded, also ones that don't redraw (publish's `revalidatePath`). Other
  refreshes (Buildbase events) keep the editor as it is. No
  server path brings a removed block back: only Undo or Ctrl+Z in the 10 s
  note re-adds it (as a new block), and so does pasting the same link again
  outside a text field. e2e: `e2e/editor-panels.spec.ts`.
- Pictures: shrunk in the browser to WebP, one-time upload token, re-read
  and stripped on the server, stored in R2 (see `app-data`).
- `creator-header` renders `headingAs="p"` in the app so the screen's h1
  stays unique; creator pages inside the app reset to `text-base`.

- How much a setting holds (#261): since ui 0.13.0 a text field's own
  `maxLength` in ui's registry (Profile's name 80, a title 120, long text
  2,000, an email 254), and `TEXT_LIMITS` in `src/lib/field-limits.ts`
  (text 300, link and picture 2,000, long text 5,000) only for a field
  without one: `textLimit` reads both. The boxes take `textLimit` as
  `maxLength` and show "75 of 80 characters" (`LengthCount` in
  `settings/parts.tsx`, named in `aria-describedby`) from nine tenths of
  it. The server checks again: `savedProps` refuses a longer value and
  the save action says which (`saveProblem`: "Name is 3,000 characters
  long. Keep it to 80."); `blockProblems` lists it at Publish;
  `settingsProblems` and the agent schema's `maxLength` cover agents.
  Save contact's Email and Phone (`contactKind`: ui's `kind` `email` or
  `phone`, else a text setting named so) are checked with ui's `cleanEmail` and `cleanPhone`
  under the box once it's left (with an email or phone keyboard), at
  Publish and for agents. Never write a second limit or checker in a
  control: change `field-limits.ts`.
- A link or picture field (`settings/text.tsx`, `settings/picture.tsx`) completes an address
  typed without its start ("example.com/cakes") to `https://…` when the
  field is left, with `fullLink` in `src/lib/full-link.ts` (only a name
  with a dot and a letter ending; mailto:, tel:, /paths, #anchors, emails
  and words are left alone). A link field (not a picture) first runs
  `contactLink`: an email address becomes `mailto:` and a phone number
  (7 to 15 digits) `tel:` (#286). A link that's still not one after leaving
  says so under its field, not only in the publish list's "Fix links";
  `contactAdvice` words it for an email or phone number, never "start it
  with https://". A web link with a login (`https://name@mail.com`,
  `linkLogin`) opens the mail site's home page, so `fitsValue` refuses it
  and it never reaches the live page.
  Policy links (`policy-actions.ts`) and short-link targets
  (`short-link-actions.ts`) run the same `fullLink` on the server before
  their checks. `legal.ts` and `short-links.ts` keep no imports, so it's
  applied in the actions, not there. Form errors say "Fix what's marked.",
  not "below": the marked box is usually above the message.
- Each section's own rule for its link (#249): `sectionFieldProblem(type,
props, path, value)` in `src/lib/section-links.ts` runs ui's own parser
  for that section (`youtubeId`, `spotifyEmbed` and the other players,
  `calendarEmbed`/`ticketsFor` or https, `cleanMessageTarget` for the
  Message card's `to` by `channel`) and says what's wrong in plain words
  (a channel or playlist in a YouTube section, another service's link, a
  short Share link, a profile, a number a message can't go to). The editor
  passes it to `SectionSettings` as `fieldProblem`, which provides it as
  the `FieldRule` context (`components/settings/parts.tsx`); `TextControl`
  shows it under the box once it's left (after the "isn't a full link"
  check, with `aria-invalid` and the same error id). `blockProblems` lists
  it for Publish and `settingsProblems(type, props, current)` refuses an
  agent's change, checked against the section as it will be
  (`sectionRuledSettings`: changing a Message card's channel alone checks
  the number already there). A new section whose link ui parses needs a
  `PLAYERS` entry or a rule in `sectionFieldProblem`, and a player whose
  frame loads from a new site needs that site in `EDITOR_PLAYER_ORIGINS`
  (`src/lib/editor-players.ts`), the app CSP's `frame-src`, or play is
  blocked in the editor on app.levuche.com (#1191);
  `editor-players.test.ts` fails until it's there. `PLAYERS` in
  `paste-link.ts` is a `Record<EmbedService, …>`, so each service ui adds
  to `EMBED_SERVICES` fails the type check until it has an entry (ui
  0.25.0 added Apple Podcasts, Twitch, X and Threads, all to `link-embed`).
- A line under any setting (#755): `SettingNote` (`components/settings/setting-note.ts`)
  is a context of `(path) => { text, tone } | null`, tone `note`, `warning`
  or `problem`. `SectionSettings` provides it from its `settingNote` prop and
  `SettingsFields` draws it under the field as `p[data-setting-note=tone]`,
  led by "Check:" or "To fix:" for the last two, inside the field's
  `[data-setting]` row. The editor's rules are `sectionSettingNote(path,
{ frame })` in `src/lib/setting-notes.ts`: today, `space` on a page with
  the profile beside the rest (tiles keep the page's space). Style
  contrast checks (#753) are one list, `STYLE_CHECKS` in
  `src/lib/style-checks.ts`: each names the group (`buttonStyle`; `surface`,
  #754, ui's `surfaceIssue` for a card in exact colours; `priceStyle`, #760,
  ui's `priceStyleIssue` for a pill with both colours; `titleStyle` and
  `detailStyle`, #748, ui's `textStyleIssue` on each fill of ui's
  `blockPaint` for the section's tone, colours and card style, so a check
  gets `{ theme, section }` as its third argument; `rowStyle`, #758, ui's
  `rowStyleIssue` with the section's `iconColor` as the tile; `buttonStyle`
  and `rowStyle` pass each of `blockPaint`'s fills as `behind`, so a
  see-through fill, ui#365's `fillOpacity`, is read as a visitor sees it,
  app#999; …) and
  reads it on the page's colours (`SCHEME_COLORS` under the design's own,
  light and dark for an `auto` page). `styleWarnings(props, design)` finds
  them at the top of a section and in its list items, by path; the page
  editor passes them to `sectionSettingNote` as `warnings` (tone
  `warning`), and `add_section` and `update_section` answer them as
  `style_warnings`. They never stop a save or a publish. A new check (text
  styles, card style, rows, prices) is one more `STYLE_CHECKS` entry.

### Pasting a link (#12)

- `src/lib/paste-link.ts` `linkChoices(text)` picks the blocks, best first,
  **only with ui's own checks**: `isSafeHref` (is it a link at all; only
  one absolute http(s) address, no words around it; `withScheme` first
  puts `https://` before an address typed without it, as
  `instagram.com/riya`, when its host is plain labels ending in a letters
  TLD), `embedFor(link, { youtubeId })` for players, `calendarEmbed`,
  `ticketsFor`, and for profiles (`socialProfile`): ui's
  `socialPlatformFromHref` (twitter.com is X; m., mobile. and country
  hosts count), ui's `cleanUsername(platform, link)` for the handle (it
  reads /in/, /channel/UC…, @name, bsky /profile/, Mastodon, and turns
  away ui's own NOT_A_PROFILE words), then `socialProfileHref` round-
  tripped: the platform's address for that handle must be the same
  address, compared by `profileHost` (no www/m/mobile, fr.linkedin and
  fr.pinterest as the bare host, twitter.com as x.com, threads.com as
  threads.net) and path. **Don't read the handle from the last path part
  and round-trip it alone**: `socialProfileHref('x', 'home')` is
  `https://x.com/home`, so x.com/home, instagram.com/explore and
  github.com/settings came back as profiles, and profile.php as a handle
  (the 6 Dec bugs on #12). The app's `NOT_A_PROFILE` (platform pages:
  home, settings, notifications, messages, jobs…) and any `.php` handle
  are turned away too, since ui's list lacks some; move them to ui's
  NOT_A_PROFILE and drop the app's copy when ui has them. A YouTube link's
  start (`t=95`, `95s`, `1m35s`, `#t=`, embed `start=`) goes into the
  block's `start` (`youtubeStart`); the link itself is kept as pasted.
  A YouTube channel's tab (`/@name/videos`, `shorts`, `streams`,
  `featured`, `about`, `playlists`… in `YOUTUBE_TABS`) is compared without
  the tab (`withoutChannelTab`), `music.youtube.com` as `youtube.com` and
  `telegram.me` as `t.me` (`profileHost`), and `name.medium.com` with no
  path is the Medium profile `name` (`mediumProfile`; ui reads only
  `medium.com/@name`, minus Medium's own `MEDIUM_SITES`). Chat links
  (`messageLink`): one path part, tried as WhatsApp (`+` and the digits),
  Telegram and Messenger with ui's `cleanMessageTarget`, kept only when
  ui's `messageHref` for it gives the same address back (so the hosts are
  ui's), `text` into `message` (`cleanMessageText`): a Message button
  first (after the Telegram card for t.me), waiting only for Name. Google
  Maps (`mapPlace`, the app's until ui has a map reader): google.com or a
  country's `/maps…`, `maps.google.*`, `maps.app.goo.gl/<code>`,
  `goo.gl/maps/<code>`, https only; the place's name from `/place/<name>`,
  `/search/<name>` or `q`/`query`, the pin from `!3d…!4d…`, else the
  map's middle `@lat,lng`: Map first. Map is still offered last but one
  for any other page (#12 doesn't ask to drop it). A Luma event's own
  page (`lu.ma/<slug>`, no `evt-` id for ui's `lumaTickets`) is
  `cardPage`: Link card first, then Link and QR code, as a Luma slug can't
  be framed. A YouTube playlist (`list=`, no video) was one too until ui
  0.25.0; now `embedFor` plays it, so it goes to the YouTube section, and
  `youtubeProblem` takes `youtubePlaylistId` as well as `youtubeId`.
  Keep no list of sites in the app: a site ui doesn't know becomes a link.
  Two lists are
  the exception, in `src/lib/section-links.ts` (#249): `BOOKING_PAGES`
  (`isBookingPage`), as ui frames any https page as a booking page, so
  Booking page is offered only for a booking service's page, and first;
  and `SHORT_SHARE_HOSTS` (`shortShareService`), the apps' short Share
  links, which `pasteLink` sends to `openShortLink`: POST
  `/api/sites/[workspaceId]/share-link` (`share-link-read.ts`: `SITE_EDIT`,
  `linkReadsUsedUp`) runs `openShareLink` (`share-links.ts`), which follows
  up to 5 redirects by hand, checking each with `canFetchLink`, stops at the
  first address the service's own player takes (or a last page's canonical
  / og:url that it takes), and drops share trackers (`si`, `utm_*`,
  TikTok's `_r`/`_t`…) when the link still plays without them. The note
  says "Opening the … Share link…", then the player is added as any pasted
  link; on failure nothing is added and the note says to open it and paste
  the full link. A profile's short Share link (`shortProfileService`:
  `pin.it/<code>`, `facebook.com/share/<code>`, never `/share/p|r|v/`,
  which are posts) goes the same way, stopping at the first address that
  `socialProfile` reads as that platform's profile, returned without its
  query (`profileOnly`); a pin, a post or a sign-in page on the way gives
  the failure note, so nothing is added for a pin.it to a pin (paste the
  full link). A map parser still belongs in ui (`mapPlace` is a stop-gap).
- Component links from the public gallery (website `/components`) come
  first: `componentChoice` reads them with ui's `readComponentLink`, only
  from `COMPONENT_LINK_ORIGINS` (levuche.com, www, dev.levuche.com), only
  for `OFFERED_BLOCKS`, settings through `savedProps`, pictures never
  (ui drops them). A component link for a block the editor doesn't offer
  falls through to an ordinary link. The Add sheet links to the gallery
  (`galleryUrl` in `src/lib/site.ts`: `${websiteUrl}/components`,
  levuche.com in production, the dev site everywhere else).
- One choice (player, calendar, tickets) is added at once; more (profile:
  card or link; a chat link: Message button, link, QR code; a map: Map,
  link, QR code; a playlist or Luma page: link card, link, QR code; a
  booking service's page: booking page, then the rest; any other page:
  link, link card, map, QR code) open
  `LinkMenu` (`edit/link-menu.tsx`): `role="menu"` with `menuitem`s named
  by their label and described by their hint, first item focused, arrows,
  Home/End, Escape, Cancel or a click outside close it and focus goes back.
- Where: right after the selected block (the profile when the editor
  opens), at the end when none is. `addAt` returns the new block. Adding,
  a paste, Duplicate and putting a removed section back are one
  `addBlock` call with its settings and place (#1184): the store inserts
  and renumbers the page in one D1 batch, so a section is never left empty
  or at the end when a later save fails. Never add a section and then
  `saveBlock` or `moveBlock` it as separate calls. The grid
  places it on every screen (`besideLayouts`; a saved arrangement goes
  through ui's `fitLayout`, which adds new blocks at the bottom). A block
  added with `after` (Add below, a paste with a section selected,
  Duplicate, which passes `copy`) is noted in the `added` ref; an effect
  after the next render runs `placeAdded` (arrange-board.tsx) on each
  screen with a saved arrangement: right under `after`, at its left edge
  (`placeBelow` in arrange.ts), a copy at its original's size kept to
  `limitsFor`, anything else at the size `fitLayout` gives, then saves it
  through `changeLayout`. Screens the grid arranges need nothing. Don't
  save an arrangement just because the editor opened: that would mark the
  draft changed.
- **The Design tab folds into groups (#706).** In the editor (`folded` on
  `DesignPanel`), each of the eight groups in `DESIGN_FOLDS`
  (`src/lib/design-folds.ts`: look, colours, background, fonts, movement,
  layout, every-section, custom-style) is a `DesignGroup`
  (`edit/design-fold.tsx`): a native `<details data-design-fold=<name>>`
  whose summary row says the group's name and a line on what's in it. Only
  Look starts open; Every section also starts open while one of its
  settings has a warning, so a fold never hides one. What a creator opened
  or closed is kept on the device (`localStorage` `levuche.designFolds`,
  read through `useSyncExternalStore`, so the server draws the default and
  the kept groups open after hydration; with storage off it's held until
  the editor closes). A folded group's own legend is `sr-only` (the row
  says it); Look holds Light or dark too, and Layout holds the frame, the
  rows, Arrange and Size and spacing with their own legends. The Brand
  screen leaves `folded` off: `DesignGroup` then draws its children as they
  are, so the cards and `[data-design-panel] > *` styles there don't
  change. A new group goes in `DESIGN_FOLDS` and in `e2e/design-folds.ts`
  (a unit test fails if the two differ). **Browser tests start with every
  group open**: `playwright.config.ts` hands the desktop, phone and tablet
  projects that kept state (`storageState: DESIGN_GROUPS_OPEN`), because
  the settings' tests aren't about the fold. Never put it in the shared
  `use`: Playwright sets `localStorage` by running a script on the app's
  address, so a Firefox context with JavaScript off (the buyer in
  `buy.spec.ts`) waits on it until the test times out. The
  fold as a creator first finds it is tested in `editor.spec.ts` inside a
  `describe` that starts with an empty `storageState`. A test that reads
  a folded group's control straight after `goto('...?tab=design')` without
  a waiting assertion can run before the kept groups open.
- **Layout is one place (owner's pick on #551: combined, not a tab of its
  own).** In the Design tab, the parts that decide where things sit are
  kept together and in this order: the frame (`[data-design-frame]`),
  Rows of the page (`[data-design-rows]`), **Arrange sections**
  (`[data-design-arrange]`, button `[data-design-arrange-toggle]`) and Size
  and spacing (`[data-design-sizing]`), all four inside the folded
  **Layout** group in the editor (#706). The button is the same switch as
  the preview header's Arrange (`arranging` in `page-editor.tsx`; on a
  phone it also moves to the preview view), is off with a reason under One
  column. A new layout setting goes in this run, not
  elsewhere in the panel: the owner's complaint was setting the layout in
  one place and arranging in another, with nothing saying so. An e2e test
  checks the order.
- **Arranging on the page itself (#551, the owner: "it should be live
  preview with real data, a separate arrange screen doesn't make sense").**
  In the `beside` frame each section's `BlockFrame` (ui 0.19.0) also gets
  `onArrange` (the place handle and the resize corner), `onNudge` (arrow
  keys, Shift to resize) and `sizes`/`onSize` (`tileSizes`), wired in
  `editor-preview.tsx` to the same `placeSection`, `nudge` and `changeLayout`
  the board uses. It changes the arrangement of `gridScreen`, the screen
  the preview's grid is really drawn for (`gridScreenAt` on the grid's
  `offsetWidth`, kept by a ResizeObserver; `[data-grid-screen]`). With the
  zoomed preview that's the screen button's own screen; the frame turns the
  pointer's zoomed pixels back into columns (ui's `BlockFrame`, after the
  ui release that has it). A drag draws `dragging` (not saved) and saves once on release;
  `[data-place-said]` tells screen readers where the section went. The
  board stays for Undo, Start over and Profile on top until those move
  beside the preview; build new arranging on the page, not on the board.
- Arrange (#9): the preview header's **Arrange** (`[data-arrange-toggle]`,
  `beside` frame and editors only) swaps the preview for `ArrangeBoard`
  (`edit/arrange-board.tsx`, `[data-arrange=<screen>]`): its own "Arrange
  for" screen group (drives the editor's `screen`), Undo/Redo (and
  Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z or Y, per screen), Start over (null = the
  grid's own arrangement) and Done. Tiles (`[data-arrange-section]`) are
  buttons named by their content: the name, then the rest of `placeWords`
  in an sr-only span (also in `data-arrange-place`, which e2e reads; it was
  `data-place` until ui's own `[data-place]` rule for placed marks made
  every tile `position: absolute; z-index: 10` and covered its resize
  corner, so never give app markup a bare `data-*` name ui styles), with the
  visible "w × h" aria-hidden. Over the kind's name a tile says what it
  holds (#531): `sectionHint(props)` in `src/lib/arrange-hint.ts` reads the
  section's own settings (a social card's platform and handle, a title, a
  picture's alt, a text's first line, a list's first item) and one picture
  address it already shows (https, same-site or blob only), drawn 28 px
  with empty alt; `[data-arrange-holds]`, `[data-arrange-picture]`. The
  kind's name stays first in `data-arrange-place`, so `data-arrange-place^="Links:"` in
  e2e still finds a tile. An aria-label would fail axe's
  label-content-name-mismatch. In reading order; arrows move, Shift+arrows
  resize, pointer drag moves and the corner square (`[data-arrange-corner]`)
  resizes, `touch-none` for tablets. The rules are in `src/lib/arrange.ts`
  (no imports, unit tested); **Profile on top** (`[data-arrange-on-top]`,
  #534) saves `profileOnTop(specs, screen)` from `page-layout.ts` for the
  tablet and the computer at once, each with its own undo step. It is an
  arrangement, not a third frame: a frame would have meant rebuilding the
  `pages` table for its CHECK, with blocks and layouts cascading from it.
  `staysInView` keeps a side block sticky only in a column at an edge, so
  a profile across the top scrolls with the page. With Design's page
  width under `DESKTOP_PAGE_WIDTH` (896 px, ui's `GRID_BREAKPOINTS`) the
  Computer screen shows `[data-arrange-narrow]` and `set_design` answers
  `width_note`: the grid picks its screen from the page's own width, so a
  computer then draws the tablet arrangement. `tileSizes(screen, limits)` gives the
  one-press sizes (#532: small 2x3 on a computer and 5x3 on a phone or
  tablet, wide, tall, large; only those inside the section's limits),
  shown as pressed buttons in `[data-arrange-sizes]` for the tile last
  focused and applied with `placeSection`, so Undo covers them; `settle` lets every section rise as far as it
  can in its order from the top (a `y` between rows picks its place),
  `nudge` moves past the next section up or down, sizes keep to ui's
  `limitsFor`. A section's own sizes go with it everywhere (ui 0.18.0):
  `pageBlocks` sets each block's `size` from
  `blockGridSize(block.type, block.props)`, and `CreatorPage`, the board
  (`ArrangeSection.size`) and the agents' `arrange_sections` pass it to
  `fitLayout`, `defaultLayout` and `limitsFor`. That is what lets a map set
  to "tile", a logo tile or a small social card be a 2-column square on a
  computer; leave `size` out anywhere and that place widens the tile again,
  so the page and the board disagree. The page's rows go with it the
  same way (ui#281): the editor's `gridRows` (`designRows(design)`), the
  board's `rows` and the agents' tool pass `rows` to `fitLayout` and
  `limitsFor`, so with even rows a short card can be one row on a tablet;
  leave it out and that place pushes the card back to two rows. `changeLayout` in the editor updates `layouts` (also passed
  to both previews) and saves after `SAVE_AFTER_MS` under the timer key
  `layout:<screen>` through `saveLayout` (checks with `readArrangement`
  against the page's blocks, then `siteStore.saveLayout`). The board's
  tiles show names and sizes, not the sections themselves; Done shows the
  real page.
- A page in the `beside` frame with only a profile and one or two `link`
  blocks (social icons are one) is one centred column on a tablet and a
  computer, until a third link, any other kind or a saved arrangement
  (ui#303, from ui 0.32.8). The profile isn't sticky there. A test that needs
  two columns gives the page a bigger section.
- The paste listener is on `document` and ignores pastes into inputs,
  textareas, selects and contenteditable (the page's own words). The "Or
  paste a link" field in the Add card does the same for touch screens,
  where there's no paste outside a field (`noValidate`, its own error).
- `PastedNotice` (fixed, bottom, `role="status"`): "Added X." with Undo
  (`aria-label` "Undo adding X"), "Add <missing field>" (focuses it) and
  Dismiss; Ctrl/Cmd+Z outside a field also undoes while it shows.
  "Removed X." goes after 5 s. Blocks start with only the link, so most
  show "Add what it is to show this block." until typed.
- Player (#255, `PLAYER_BLOCKS` in `blocks.ts`): `addFromLink` posts
  `{ link, kind: 'player' }` to the same link-card route, which calls
  `playerDetails` (`src/lib/player-details.ts`): the service's keyless
  oEmbed (`OEMBED`: YouTube, Spotify, SoundCloud, TikTok, Vimeo, Loom;
  Apple Music, Deezer and Instagram have none open) for `title` and
  `thumbnail_url`, then the page's og tags for what's missing, picture kept
  with `keepPicture`. YouTube gets its title only (its cover is copied at
  publish, `video-covers.ts`). `fillPlayer` in `link-details.ts` sets
  `title`/`poster` only where empty, and the note's "Add …" is worked out
  again after. e2e answers player reads with an error in `openEditor`, so
  no test reaches the web; a test that wants a read routes it itself.
- When a page says too little (no title or picture) or can't be read at
  all, `readLinkCard` (`link-card-details.ts`) asks the oEmbed answer
  (`oembed-details.ts`): one the page's head names
  (`<link rel=alternate type=application/json+oembed>`), else a known
  keyless one (the players' `OEMBED`, X via publish.twitter.com, Reddit,
  Pinterest, Flickr). The page's own words win; oEmbed fills gaps. Tested
  on dev (Dec 2026): Instagram posts and reels, Threads profiles, GitHub,
  news sites read fully from the page; an Instagram profile, X post pages,
  LinkedIn and Amazon block servers (the owner chose no paid preview
  service for now); YouTube puts its tags in the body past the 512 KB
  head read, so YouTube links use oEmbed. Meta's Instagram oEmbed needs an
  app token and has had no cover since Nov 2025, so it isn't used.
- Link card (#5): starts with `{ href, title: site name }`, then
  `fillFromPage` fetches `POST /api/sites/[workspaceId]/link-card`
  (`{ link }`, JSON only, same site only) and gets `{ ok }` or `{ error }`.
  It is a route and not a server action on purpose: Next.js runs a page's
  server actions one at a time, so a slow page read held up every save
  after it (e2e "a slow link card read doesn't hold up other changes").
  The same read (`readPage`) backs "Read the page again" in an open link
  card's settings (`ReadAgain` in `edit/read-again.tsx`, above the fields,
  `[data-read-again]`, a button and a `role=status` line):
  `refreshLinkCard` in `link-details.ts` replaces title, line, picture and
  icon with what the page gives and keeps the rest; a new picture with no
  description drops the old description. No timed refresh: a card changes
  only when the creator asks, and the live page only when they publish.
  Keep slow reads out of `actions.ts`. `readLinkCard` in
  `src/lib/link-card.ts` checks `SITE_EDIT`, then reads the
  page's head (`src/lib/link-details.ts`: open-web addresses only, every
  redirect checked, 5 s, 512 KB, `LINK_LIMITER` 30 a minute per creator)
  and copies its preview picture and PNG/JPEG/WebP icon into the site's
  pictures (`keepPicture`; .ico and SVG icons are skipped). `fillLinkCard`
  fills only fields still empty or the starting site name, so typing
  during the read wins. The note says "Reading the page…", then "filled in
  from the page" or "couldn't be read, so check its title". e2e pastes a
  `.example` address, which is never fetched, so CI needs no web.
- Live pages (levuche.page) run no script and frame nothing (`app-sites`),
  so players, maps, calendars and booking pop-ups show only their cover
  there until that changes. Publish doesn't check packs yet (#197): the
  media pack's players are offered to everyone.

### Style presets in the editor (#730, owner 9 Dec 2026: per page, copy to others)

`StylePresetBar` (`edit/style-preset-bar.tsx`) sits at the top of a section's Style tab (`SectionSettings`' `styleTop`). It picks a preset (native select), saves the section's look as a new one, lists the look settings the section sets its own way ("Changed on this section", each with "Use the preset's") with "Update the preset", and renames, copies to another page the person edits (`copyTargets` reads `listSites()` `canEdit`) or deletes. Actions in `edit/preset-actions.ts`, all `siteAction('edit')`; a copy also needs edit on the target. The editor `settle()`s a section's waiting save before a preset action, and `updatePreset` hands back every section it rewrote so their `savedAt` stay right. Viewers only read "Follows the style preset X". A preset only fits sections of the same type; the look is the Style tab's fields (`presetKeys`).

## Policies (Settings → "Your policies")

One inline choice per policy (`PolicyCards`, `policy-cards.tsx`): a card
(`li[data-policy=<kind>]`, h3) for each of the four kinds, then "Other
pages" (`li[data-policy-page]`, h4) and the "Add another page" form. Each
card is one `<form aria-label=<label or title>>` with a hidden `slot`
(kind, `page:<id>` or `new`) and two or three submit buttons sending
`intent`: link ("Use my link" / "Save link", primary), remove ("Remove
link", danger) and write ("Write one here", outline, hidden when the page
has `MAX_POLICIES` policies and linked pages together). So every choice
works without script. `policyChoice` writes with `startPolicy` and
redirects to the editor, or links/removes with `changeLegal` +
`withLegalLink`. A written card shows `policyState` (one line: draft,
published, on the page, and "your page shows your link instead" while a
link stands in) and Open; a kind written and still linked offers "Remove
the earlier link". Written policies have no Remove on the card; that's in
the editor. Things that bit before and must not come back:

- A kind that is both written and linked shows one card, never two
  places; the footer shows the written one once it's on the page.
- `footerPolicyLinks` orders the foot by `LEGAL_KINDS`, not by when each
  policy was made, then other written pages, then custom links.
- `policyCount` (First steps) counts only written policies with a
  published version (`newest`), not drafts.
- Never write the whole `legal` object from a form: `changeLegal` reads,
  changes one slot and compares-and-sets, retrying, so another tab's link
  isn't wiped.
- A title for another page is required; there's no title box on the four
  kinds.

The editor (`policy-editor.tsx`, `aria-label="Your policy"`) saves the
draft 1.2 s after typing stops by `requestSubmit(save)`, so Save draft
works without script too. With script, `onSubmit` prevents the default
and sends the `FormData` through `startTransition`: a form's own action
makes React reset uncontrolled fields to `defaultValue`, which undid every
autosave and anything typed while it ran. Its buttons type the rich text marks
(`src/lib/policy-format.ts`). A button's face is a letter or an icon,
never words missing from its `aria-label`: a typed "1." on Numbered list
failed axe's `label-content-name-mismatch`, so the lists are icons. Bold and italic leave
spaces at the selection's ends outside the marks (`**Who **` isn't bold, and
a double-click takes the trailing space). "Publish this version" is a `<dialog>`
inside the same form: its submit sends `intent=publish`, which saves and
publishes in one action. When the page is live and bought
(`canRepublish`), it has two buttons instead: "Put it on my live page now"
(`intent=publish-now`, then `siteStore.republish`) and "Wait for my next
page publish". A published version the live page doesn't show offers "Put
it on my live page now" (`putOnLivePage`); a live one offers "Take it off
my live page now" (`keep=false`) before it can be removed. A policy with no draft shows its newest version
with Start a new version; `?version=N` reads an older one. Every policy
screen says it's a starting point and not legal advice; never call a
policy "compliant".

The old `/policies` and `/policies/new` routes only redirect. Link boxes
are `type="url"`, `noValidate` (the server's message is the one shown),
errors per box (`data-policy-error`) with `aria-invalid`, `role="status"` /
`role="alert"` per card. e2e finds a card with
`getByRole('form', { name, exact: true })` (`card()` in
`e2e/policies.spec.ts`); policies.spec also runs on the tablet project.
`PrivacyReminder` (`src/components/privacy-reminder.tsx`) shows on the
editor and on Publish when a block sells or collects details and there's no
Privacy policy link and no written Privacy policy with a published version
(a draft doesn't go out with the page). Both screens pass `policyStore.list`
as `written` (`privacyReminder`, `draftPrivacyReminder`), and pass the
blocks with their props, not only their types: a block that can sell counts
as selling only once it's linked to a real product (`sellsProduct` in
`src/lib/blocks.ts`, B4). A booking or membership card with a typed price
and no product brings no reminder. It never hides Publish.
`PriceReminder` (same file, #664) shows on Publish only, when a section
shows a price of the creator's own with no product (`showsOwnPrice`,
`src/lib/shown-prices.ts`: any `price` setting with an amount above zero,
but Top picks', which are other sellers') and the site has no Refund policy
or no Legal notice (`draftPriceReminder`). It never hides Publish either.
`AccessibilityList` (`src/components/accessibility-list.tsx`, #734) lists
what may be hard to read or use, folded with its count, under the editor's
heading, at the top of its Publish sheet and on Publish: the notes come from
`src/lib/accessibility.ts` over ui's checks, never hide Publish, and each
opens its setting. In the editor that's `openNote`; from Publish it's
`?setting=` (`initialSetting`), taken off the address once answered. The
page's custom style is in a folded Design group, so it's opened with
`keepDesignFold` first. A new kind of note goes in `accessibility.ts`, so
the editor, Publish and `check_design` all get it.
Visitors are
never left with no notice: with no Privacy policy of the creator's, the
line under a form links Levuche Privacy instead (`formPrivacyLink`, #662).

## Publish (`/sites/[workspaceId]/publish`)

Under the Page tab; h1 always "Publish". From `xl` the screen is two
columns (`xl:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]`, `main` widened to
`max-w-app-content`); below `xl` the second one sits under the first. It's
`[data-before-after]` "Before and after" (`publish/before-after.tsx`),
shown whenever the draft's home page has a section: the live version
(`[data-before]`, frame `/view/<id>/live`) on the left and the draft
(`[data-after]`, `/view/<id>/draft`) on the right, each a sandboxed Preview
frame (see Preview screen) at Phone, Tablet or Computer width scaled to fit.
They scroll together: `ScrollTogether` in the frame posts
`{type: SCROLLED, share}` (0..1) to its parent and follows `SCROLL_TO`;
`BeforeAfter` passes one frame's share to the other, matched by
`event.source`. Only a number crosses (`readScrollMessage` clamps it,
`src/lib/page-view.ts`). Below `sm` a "Before or after" switch shows one at
a time; the other stays laid out under it, `invisible` and `absolute`, never
`display: none`, so it keeps scrolling with the one shown (a hidden frame has no
height to scroll, and a switch can beat the last scroll message). The line under
the heading follows the same width: "…beside your draft. They scroll together."
(`[data-side-by-side]`) from `sm`, "Switch between what visitors see now,
version N, and your draft." (`[data-one-at-a-time]`) below it. With nothing live yet the heading is "Your page" and only the draft
shows. The words are inside frames: reach them with
`frameLocator('[data-after] iframe')`, never `page`.
`publishProblems(draft, kept)`
(`src/lib/publish.ts`) lists "Needs a fix" items linking to
`edit?block=<id>`; Publish shows only when none. `blockProblems` names
numbers out of range, fractions where a field steps in whole numbers
(`wholeOnly`, so 2.5 rows) and colours ui can't use, at any depth
(`unusableValues`: "“7” for stars in quote 2 won’t show. Use a whole number
from 1 to 5.", #257); `readyProps` leaves them out of the page. It also flags an uploaded
picture no longer kept for the page (`kept` from `keptFiles` over
`draftFiles`; `MISSING_PICTURE` on that block) and colours too faint to
read (`designProblems`, ui's `contrastIssues`, one `Design` item linking to
`edit?tab=design`). Two sections on one page with the same name for links
(`linkName`, ui's `anchorId` over a setting named `id`) flag the later one,
since a jump link reaches only the first (#246). `blockProblems` drops "in
<list>" when the list is the section's only one. The editor's Publish sheet runs the same checks
client-side: `missingFiles` comes from `edit/page.tsx`, the design from
its state. `publishSite` re-runs them on the server. Then the buy box if not paid (`levuche-sign-in-billing`), then the
publish form with an optional note (≤200), only when never published or
the draft has changes or `policiesChanged`. The form, and the editor's
Publish sheet, list the policies (`PolicyPins`, `policies/policy-pins.tsx`):
each published one ticked at its newest version, drafts as "not included,
publish it first". A hidden `policies` field marks that a choice was made,
so `chosenPolicies(form)` reads none ticked as none, and no field as all.
Earlier versions (Settings → More) list each version's policies.
Before `store.publish`, `videoCovers` (`src/lib/video-covers.ts`, #262)
copies YouTube's cover for each video section with none into the site's
pictures and passes it as `covers`: the version shows it, the draft keeps
what the creator chose (`withCovers` in `db.ts`). Agents' `publish_draft`
does the same. Right after publishing, a `data-live-link` card
"Your page is live" with the link and a primary Share; after the first
publish it also has `AffiliateLine` (see Home). Earlier versions
and the private link are in Settings → More. Outcome via `?done=`.

What AI agents changed since the live version shows above the form, in a
bordered `data-agent-changes` region "Changed by an AI agent"
(`agentChangeLines`): one line per section with "See it"
(`edit?block=<id>`) and each link written out ("Goes to …",
`data-agent-link`), one line per page reordered. A section's links include
those written inside its text (`textLinks`, `RICH_TEXT` in `blocks.ts`:
the `text` of a text section and of a policy page), so a link hidden in a paragraph is written out
too, and `blockProblems` stops publishing when one won't open ("The link to
“…” in your text won’t open", #258). The form's hidden
`agentSeen` is the newest change listed; `publishSite` answers
`done=agent-changed` and publishes nothing when a newer one exists. The
editor's sheet shows "Look over the changes" (a link here) instead of its
form while `publishing.byAgents` (docs/AGENTS.md).

### Discard changes (app#1061)

- **Where**: under "Your draft", for whoever may edit (`allows('edit')`:
  owner, admins, editors; a viewer sees neither part). `section#discard`
  is one of two: `data-discard-changes` ("Don’t want these changes?", with
  what goes back from `changesInWords(sinceLive.changes)`, such as "2
  sections and the design") while the site is live and `store.sinceLive`
  finds a difference; else `data-discarded-changes` ("Changes discarded",
  who and when, "Put the changes back") while `store.discarded` answers.
  Neither shows for a page never published. The editor's Update sheet
  links to the list above it ("See what changed on Publish",
  `/publish#changes`). "Changes discarded" says what the put back would
  bring (`changesInWords(discarded.changes)`), since the last discard may
  have been one part.
- **The words come from the difference, not from `hasDraftChanges`**: a
  draft typed over and typed back has a newer `draft_changed_at` and
  nothing to discard, so the section stays away while Publish is still
  offered.
- **The confirm** is `publish/discard-changes.tsx`: a `Sheet` that says the
  version the draft goes back to and what that puts back, "Keep my
  changes" first with the `autofocus` attribute (set in a ref, so
  `showModal()` starts on the safe button each time), then a `PressOnce`
  "Discard changes" in `danger-fill` ("Discarding…" while it's sent). Its
  `key` is the draft's changed time plus `?done=`, so the dialog is a new,
  closed one whenever the screen is drawn again; without it a refused
  discard came back with the dialog still open over the reason.
- **Actions** (`publish/actions.ts`, `siteAction('edit', …)`):
  `discardChanges` sends the hidden `seen` (the `draft_changed_at` the
  screen drew) to `store.discardDraft`; `putChangesBack` calls
  `store.putBackDraft`. Both end in `done()`. Outcomes in `outcome.ts`:
  `discarded`, `put-back`, `discard-changed` (the draft was saved after
  the screen was drawn: nothing discarded), `discard-busy` (three tries,
  each met a newer save), `discard-nothing` (already the live version, as
  for the second of two people who discard at once) and `not-put-back`.
  How the write is made whole is in `app-data` ("Writing the whole draft
  at once").
- **Not part of it**: a policy's own draft (the section says so when one
  has changes), the contact details buyers see, products, short links and
  the page's address. None of them is in a version.
- **A discard an AI agent made (app#1083)**: `discarded.agent` is the
  agent's client id, and both notices then start "An AI agent you
  connected discarded …" (or "An AI agent Sam Rivera connected"), never
  "You discarded". The Publish form's hidden `agentSeen` is
  `agentSeenMark(newest agent change, discarded)` (`src/lib/publish.ts`),
  and `publishSite` compares the same: an agent's discard made after the
  screen was drawn stops the publish with `agent-changed`, as an agent's
  change does. Keep the two calls the same. Tools: skill `app-agents`.
- **Tests**: `src/lib/draft-changes.test.ts`, `src/lib/discard-draft.test.ts`
  (every part, a save landing during a discard, two discards at once, 60
  sections), `e2e/publish.spec.ts` from "changes are discarded after a
  confirm" on (phone, tablet and computer), and the three states in
  `e2e/layout.spec.ts`.

### What changed (app#1062)

- **Where**: `section#changes` (`data-what-changed`,
  `publish/what-changed.tsx`), just above "Your draft", while the site is
  live and `sinceLive.changes` isn't empty. Everyone on the site sees the
  list; only `allows('edit')` gets "Discard" and the put-back note.
- **The lines** come from `changeLines(changes, draft, live)` in
  `src/lib/change-lines.ts`: the section's name as the editor's list has
  it (`blockPanel(type).label`), a few of its words (`sectionHint().holds`,
  from the live version for a removed one), "Changed", "Added" or
  "Removed", and where "See it" goes (the editor at `?block=<id>` or
  `?tab=design`, a Settings row at `?open=<row>#<id>`; none for a removed
  section). A new kind of `DraftChange` needs its line here, or the
  type-check fails.
- **Discard on a line** is a plain form per line (`discardChange`, hidden
  `key` and `seen`), so it works without scripts; `PressOnce` holds it at
  "Discarding…". No confirm: the list's first row (`data-discarded-changes`
  inside the list) says who discarded what and offers "Put the changes
  back", the same `putChangesBack` as after a whole discard. Buttons keep
  the app's sizes (44 px on touch); each has its line's name for screen
  readers ("Discard: Profile (Sam R.)"). "See it" and "Discard" sit in one
  group that doesn't shrink, so where the line is too narrow for both
  (under about 420 px) they move under the line's words together. Without
  the group, 390 px put "See it" beside the words and "Discard" below.
- **Outcomes**: `discarded-part` (others are left), `discarded` (that was
  the last change), `discard-part-nothing` (someone put that part back
  first), and `discard-changed` / `discard-busy` as for a whole discard.
- **Tests**: `withoutChanges` in `src/lib/draft-changes.test.ts` (each kind
  alone, where a removed section comes back, 400 random mixes),
  `src/lib/discard-draft.test.ts` from "one change is discarded" on (each
  kind in D1, two people, a stale screen, agents' lines, put back and its
  end), `src/lib/change-lines.test.ts`, `e2e/publish.spec.ts` from "What
  changed lists each part" on, and the list in `e2e/layout.spec.ts`.

### Selling checks on Publish (#192)

- One list, `sellingGates(draft, context)` (`src/lib/selling/gates.ts`,
  pure), runs on the editor's Publish sheet, this screen, `publishSite` and
  the agent's `publish_site`. Its context comes only from
  `loadSellingContext` (`src/lib/selling.ts`), the one place that asks
  Buildbase about selling (seller, items) with the creator's session.
  For items this workspace sells it also reads the seller's own item and
  its file series' published releases (`workspaces.items.get`,
  `workspaces.releases.list`, both needing `workspace:selling:view`), so
  `product-empty` (#357) stops a download whose variant gives buyers no
  published file, link, message or other benefit; its fix goes to
  `?open=selling`.
- Free sections go ahead (rule 14): `needsSellingCheck(draft)` is false for
  a page with no `sell` ref, no `selling`-group section and no section
  Levuche doesn't offer (`notOffered`, in `section-menu.ts`). Then
  nothing is loaded, no hidden `sellingSeen`, no lines, no summary, and the
  button keeps its word. The e2e test `selling-gates.spec.ts` guards it,
  with the stand-in's `/e2e/reads` showing no seller or item read.
- Shipped products (#349, `src/lib/selling/shipped.ts`): Buildbase type
  `physical` in Featured product and Product in a list, fixed prices only.
  A press keeps every variant's price (`SaleCard.choices`), so
  `choices-changed` holds a page whose sizes changed since, and
  `shipping-missing` one no rate can send. `loadSellingContext` reads
  `context.shipping` (the type's countries and the creator's rates) only
  when something on the page ships, and then `policies-missing` asks for the
  Shipping and returns policy too (`AddShipping` in `policy-cards.tsx`,
  `data-policy-shipping`). Selling > Shipping (`selling/shipping/`) and New
  shipped product show only once the owner has made the type in Buildbase.
  Never work out reach anywhere but `rateReach`/`shippingOptions`: a buyer
  can pick only a country every rate covers. e2e: `shipped.spec.ts`.
- Orders to ship (#401): `order-shipping.tsx` in the order sheet of Selling >
  Orders, on the SDK's `useSellerShipments`, as Refund is on
  `useRefundSale`: from the browser as the person, checked by Buildbase, so
  there is no server action, route or agent tool of ours to guard. Use our
  own form (`src/lib/selling/parcel.ts`), not the SDK's `<ShipOrder>`: its
  dialog opens in the page's body, under our sheet's native `<dialog>`, so
  nobody could press it. `SaleDetail.ship` (`sales.ts`) says where an order
  stands and holds the address: draw it only inside `data-clarity-mask`,
  and keep it out of `orderTexts` and `ordersCsv`.
- Selling > Affiliates (app#1022, `selling/affiliates/`): the page's own
  affiliate programs, only where `OWNER_AFFILIATES` is on. Levuche's own
  screen on the SDK's hooks (`useSellerAffiliatePrograms`,
  `useSellerAffiliateOptions`), never the SDK's `<SellerAffiliatePrograms>`:
  that one offers fixed amounts, other payout methods, a click window and
  shares that Levuche's limits in Buildbase always refuse. The form offers
  only what `LIMITS` (`src/lib/selling/owner-program-form.ts`) allows, so
  change it with `affiliates.sellerLimits`. After every change
  `keepPageInStep` keeps `owner_programs`, which the page's footer link and
  `/affiliates` go by; when it fails the screen says so and offers Try
  again. Fans are the shared table (`fans-table.tsx`), those waiting first,
  with whether they added PayPal, never the address (`payPalAdded` reads
  both shapes of Buildbase's answer),
  and their count shows in Selling's menu (`SubMenuItem.count`). A waiting
  fan also emails the owner and admins (`fan-waiting.ts`). "Approve" is a
  banned word here: say yes. e2e: `affiliates.spec.ts` with
  `stand-in-affiliates.mjs`, with a picture of each screen in the
  help-pictures artifact.
- Refund in the order sheet gives back all that is left, and an order in
  parts (a service's deposit and rest, #395) goes back one payment at a
  time: Buildbase refuses a refund there that names no payment ("This
  refund cannot be made as asked"). `refundSteps` (`sales.ts`) says which
  refunds to ask for: one that names nothing for an order paid at once,
  else one `paymentId` for each payment with something left, oldest first.
  The list leaves `payments` out, so the sheet reads the order on its own
  (`useSalesApi().get`) before it asks, and shows what went back when a
  later payment is refused. `refundAll` (`service-work.ts`) does the same
  on the server for Turn down and refund. Found on dev (24 Dec 2026): a
  delivered order with both parts paid couldn't be refunded from Orders.
  e2e: `services.spec.ts` presses it; the stand-in answers a refund as
  Buildbase does, `{ order, refund }`.
- Two people refunding one order (#1553): every refund sends
  `seenRefunded`, what the sheet showed as refunded (each step of an order
  in parts sends what the step before left). `refundWhatIsLeft`
  (`src/lib/selling/refund-race.ts`) runs the press on the hook's `refund`
  and `useSalesApi().get`: after any refusal it reads the order again, and
  a total that moved is a race (`raced`): nothing more is asked, the sheet
  shows the order as read and says who was faster (`sheet.raced`,
  `data-order-refund-raced`). Read the race from that re-read, not from
  `useRefundSale().conflict` alone: the hook's state isn't there yet when
  `refund` resolves; the sheet uses `conflict` only when the re-read fails.
  A platform before the selling release refuses the field (400) and the
  SDK asks again without it, so nothing else is needed for today's server.
  `useRefundSale().refund` resolves null without asking anything until the
  SDK has the signed-in user (`sellerKeyOf` needs the user id, even for a
  workspace): the confirm button waits for `useSaaSAuth().user?.id`. Found
  by `receipt-and-refund.spec.ts` on CI (26 Dec 2026), where a press in
  the page's first moment sent nothing.
- A refund that fails later (tried on dev with Stripe's card for it, 28 Dec
  2026): Buildbase keeps it in `refunds` as `failed` or `canceled`, puts the
  order back to paid and `refunded` back down, so Refund shows again. The
  sheet lists it with `sheet.refundFailed` (`data-order-refund-failed`),
  from `failed` on `SaleDetail.refunds`. #1814 adds "I paid them another
  way".
- Send the receipt again (#1553): `order-receipt.tsx` under the buyer in
  the order sheet, on `SalesApi.resendReceipt` (not `useResendReceipt`,
  whose `errorCode` can't tell today's live server, a bare 404 with no
  code, from Buildbase being down). `receiptRefusal` and
  `receiptRefusalWords` (`src/lib/selling/order-receipt.ts`) say each
  refusal: `RECEIPT_LIMITED` with `retryAfterSeconds` up to 60 is the
  minute's, over 60 the day's three; `ORDER_NOT_FOUND`, a 409 (no order
  page), 403, a bare 404 (no route yet: the button goes) and anything else
  (try again). Shown by `mayResendReceipt`: `sell`, an order still paid,
  with an email. From the browser as the person, so Buildbase checks
  `workspace:selling:manage`. e2e: `receipt-and-refund.spec.ts`; the
  stand-in has the route, its limits, the 409 race and
  `/e2e/old-platform`.
- Lines are `<li data-needs-fix data-selling-gate=<code>>` in the same list
  as `publishProblems`, one fix each (`gateLine`, words from
  `selling-copy.ts`). Fixes go to `sellingPaths(workspaceId)`: `/publish#buy`
  (the buy box has `id="buy"`), `/selling` and `/settings?open=selling`
  (Start selling and Settings > Selling, #187), `?open=policies`,
  `?open=packs` (#196) or the section (`edit?block=<id>`; the sheet opens
  it in place). `selling-off` opens the first selling section.
- Anything unread fails closed: `SellingCantCheck` (`role=alert`,
  `data-selling-cant-check`) instead of the form; payouts paused is only a
  `PayoutsPaused` note (`data-payouts-paused`) above the form.
- The editor reads its context once, when `edit/page.tsx` loads, so a
  selling section added, picked or put on sale since points at an item or
  press the context never read (#803). `PageEditor` then calls
  `router.refresh()` once the draft is saved: `FreshEditor` keeps the
  editor as it is and only `publishing.selling` changes. It asks once per
  set of selling sections (`sellingRead`), so a read that really fails
  still says it can't check. `SaleCard` calls `onPutOnSale` after a press
  is recorded, which refreshes the same way. Don't send creators to
  reload for this: `selling.spec.ts` opens the sheet after a pick and
  after Put on sale, with no reload.
- All clear: `SellingSummary` ("Selling on this page", one
  `data-sale-row` per section) and the button reads "Publish and put N
  things on sale" (`publishLabel`). It is `PressOnce`
  (`src/components/press-once.tsx`): disabled and reading "Publishing…"
  while the form is sent, so a double press doesn't publish a copy as
  the next version; so is the editor's Publish sheet button (also held
  while the last change saves). "You get about" joins each row once the
  app's split moves to kit's `feeSplit` (#192, held by the cap above), from
  the same function as the sale card so the two agree. The hidden `sellingSeen` is `salesSeen`;
  `publishSite` answers `done=selling-changed` when the sales differ, and
  `done=selling-<code>` / `selling-cant-check` when a gate holds
  (`sellingRefusalWords` words them). It then pins the sales' confirmation
  ids to the new version (`version_sales`, see `app-data`).
- Start selling (`/sites/[workspaceId]/selling`, #187) is one `<ol>` of
  six `li#<step>[data-step][data-step-state=done|current|later]`: buyPage
  (BuyButton, or a link to Publish when the price can't be read),
  sellerTerms, payments, contact, policies, firstProduct. Only the current
  step shows its body. contact (#1516) holds Seller details'
  `SellerContactForm` and is done once `readSellerContact(sites.legal)`
  finds an email, as the `seller-contact-missing` gate asks. While
  Buildbase asks who sells (#1554, `facts.needsDetails` from
  `selling.needsSellerDetails`), contact comes before payments
  (`startStepOrder`; number steps from `start.steps`, never `START_STEPS`),
  goes by `steps.whoSells` words (`startStepWords`, also in Overview's
  what's-left list and `SetupPending`), and needs a legal name too
  (`facts.whoSells`); payments passes it as `<SellerHome sellerDetails>`
  (`sellerDetailsOf`). Pass the saved contact to its form, never null, or
  its `seen` check refuses the save. `startSellingFor` (`selling/load.ts`) works it out from
  Buildbase (the creator's session), the published Seller terms
  (`legal/seller-terms` in Buildbase Docs, read with
  `BUILDBASE_API_TOKEN`, docs:read; its front-matter `version` must be in
  `SELLER_TERMS_VERSIONS` and its hash must match, else no form and a
  staff alert to `REPORT_ALERT_TO`) and the page's policies. sellerTerms
  shows the made-up fee example (`exampleSaleFor`, drawn with
  `SaleSplit`), the terms in `<details data-terms-text>` and
  `[data-agree-form]` only when the fee rule loaded too: a required
  "I’m 18 or over and agree…" box and Agree and continue, the server
  action `agreeOnStart` (`siteAction('connectPayouts')`: owner only;
  everyone else sees `[data-ask-owner]` and no steps). It redirects with
  `?done=<outcome>#sellerTerms`. The payments step holds Buildbase's
  SellerHome (Stripe onboarding is the owner's, in Buildbase's screen;
  agents never do it). The policies step lists Terms, Refund policy and
  Privacy policy as Written (linked, or written with a published
  version), "Draft, not published yet" (written in Levuche but never
  published: `sellingPolicyDrafts`, `StartFacts.policyDrafts`) or Not
  written yet. A draft never ticks the step: creators read "Not written
  yet" over a waiting draft as a bug. `[data-not-open]` outside the pilot,
  `[data-cant-check]` when Buildbase or the terms didn't answer, and
  `[data-ready]` once all five are done. The firstProduct step also holds
  `DownloadFiles` (`selling/download-files.tsx`, #779), as Settings >
  Selling does: Buildbase's product form ("What a buyer gets") has no
  files, so each download or free download (`givesFiles`: `typeKey`
  `download` or `free-download`, `FILE_TYPES`) gets a closed
  `<details data-download>` row; opening it reads the item, and one
  with no `file` benefit gets "Add files to this download", which saves
  the whole item (`itemDraftOf`) plus a `file` benefit on the series
  `levuche-<itemId>` (`withFiles`, `src/lib/selling/download-files.ts`);
  then Buildbase's `SellerFiles` uploads and publishes releases of it.
  The order page already serves the newest published release. The upload
  goes from the browser to a signed Google Cloud Storage URL, so
  `https://storage.googleapis.com` is in `connect-src`. A product editor
  left open from before the files were added saves its stale copy and can
  drop them: reopen it. Buildbase can answer an upload's complete call
  with 409 `UPLOAD_FINALIZING` ("The file is being checked") and finish
  storing the file by itself later; `SellerFiles` shows that as an error
  and never looks again, and it has no callbacks. So `FilesWithRefresh`
  watches its box for a `[role="alert"]`, then polls its own
  `useSellerFiles(workspaceId)` (`nextFilesLook`: 5 s, then 15 s, about
  10 minutes in all) and remounts `SellerFiles` with a new `key` once
  Buildbase holds more files than `bb-seller-file-list` lists
  (`hasUnlistedFiles`); other errors stay up. "Refresh files"
  (`data-download-refresh-files`) remounts by hand. e2e: `start-selling.spec.ts`
  (desktop and phone), with the stand-in's `/api/docs/path` serving
  `MADE_UP_SELLER_TERMS`.
- Start selling records the account holder and the Seller terms (#187).
  `SELLER_TERMS_VERSIONS` lists 1.1 (effective 11 Dec 2026), 1.2 (24 Dec
  2026, #1454's countries) and 1.3 (28 Jan 2027, the Services,
  Goods and Bookings sections of #348, #349 and #344;
  `announcedAt` is the same day, because Home's card links to levuche.com,
  which shows the old text until then); the newest in effect must be the one published
  at `legal/seller-terms`, so release the row first and publish the doc
  right after, or nobody can agree in between; with the list empty, every selling
  page showed terms-stale in production. A new version is a row with the
  hash from the website's `content/legal-versions.json`. Test builds
  set the versions through the `SELLER_TERMS_VERSIONS` env (JSON, in
  `e2e/e2e.env`); a deploy leaves it unset. A new version (#198) holds
  terms-stale only from its date; agreeing early on Home is kept, and a
  terms or fee change never makes a sale card stale (`cardCurrent` reads
  ten keys only: item, variant, price, amount, currency, type, and the
  price mode, minimum, suggested amount and maximum, #357). The context
  carries every one of those keys for each press through `pressedCard`
  (`current.ts`): a copy that left out the pay what you want keys made
  every pay what you want section read "price changed" on publish, and
  Confirm new price could never clear it.
- The editor reads the selling context once, when `/edit` loads. A section
  added and put on sale after that has its item missing from the context,
  so Update your page answers "Can't check selling right now"; its Try
  again reloads `/edit`, which reads the context again.
- Dev only, `SELLING_SKIP_AGREEMENTS=on` (`agreementsSkipped`,
  `src/lib/selling/switches.ts`) ticks the Seller terms, the account holder
  and the three policies in `loadSellingContext` and `loadStartSelling`, so
  a dev test page sells without them. Something shipped still needs its
  Shipping and returns policy there: its buy page takes no order without
  one. It never applies in a build for
  production's Buildbase environment or at production's app address; tests
  in `current.test.ts` and `start-selling.test.ts`.

The buy box's button is `BuyButton` (`src/components/buy-button.tsx`): the
submit inside `BuyForm` for the `site` add-on that also sends the analytics
event `checkout_opened` (`value` in major units from `priceValue`,
`currency`). It is disabled while its form is pending (`useFormStatus`,
which covers BuyForm's own async action too) and reads "Opening checkout…",
so a double press opens one checkout, not two. Keep this event even though
the SDK now sends its own `checkout_started`: it's the second step of the
staff funnel (`docs/FUNNEL.md`). Ids and amounts only, never a name, email
or page address.

## Buying: the page and its add-ons (`buy-actions.ts`)

- Every buy form is `BuyForm` (`buy-form.tsx`, `feature` and `workspaceId`
  props, a hidden `workspaceId` field and a submit inside). It starts the
  checkout in the browser: `prepareBuy(slug, form)` runs the guard and
  checks below on the server and answers either `{ to }` (where a refusal
  goes) or the add-on request, then the SDK's `usePurchaseAddOn` opens
  Stripe (`redirect: false`, then `window.location.assign`). Started there,
  the Stripe session carries the SDK's `bb_` tracking (consent, Meta's
  `fbp`/`fbc`, page URL, device, `bb_event_id`), so Buildbase's server sends
  the Purchase to Meta as a website event, deduplicated with the browser's
  (Dec 16 2026: started on the server it went as `system_generated` with no
  browser ids, so Meta couldn't tie the sale to an ad). Don't go back to a
  plain `<form action={buyAddOn…}>`. `buyAddOn` stays only as BuyForm's
  fallback when sign-in isn't configured (no SDK provider).
  `CheckoutReturn` (`src/components/checkout-return.tsx`) calls
  `useCheckoutCompleted` on the return pages (Publish, Settings, Domain)
  for `done=paid|badge-paid`; the SDK sends the browser Purchase
  once Buildbase confirms it, once per checkout.
- The checks are `checkBuy` in `buy-actions.ts`, shared by `buyAddOn` and
  `prepareBuy`. The slug comes from the browser,
  so only the features the app sells are taken (`isSoldFeature`: `site`,
  `pages`, `domain`, `no-badge`). The offer is found by the feature it grants
  (`addOnOffer`, `addOnFor`), never by slug, name or price; prices live in
  Buildbase (Billing > Add-ons).
- `siteAction('buy', …)` (#438): `workspace:billing:manage` (owner and
  admins), checked on every call; screens show Buy by `getSite().allows('buy')`.
  Anyone else lands on `done=not-allowed` (Publish) and no checkout opens.
- The page itself is never offered twice (owner, 5 Dec 2026).
  `buyStep` (`src/lib/billing.ts`) decides the buy box: `buy`;
  `confirming` when back with `?done=paid` before the entitlement shows
  the page bought ("Your payment is being confirmed", "There's nothing
  more to pay", no Buy button); or `cant-check` when Buildbase sent no
  composed entitlement (`getSite().paidKnown`, `entitlementIsKnown`), so
  nothing is sold. `checkBuy` refuses a bought page with
  `done=already-paid` and an unknown one with `done=unknown`, both saying
  nothing was charged. e2e covers both boxes in `publish.spec.ts`.
- `getSite().noBadge` (`ownsNoBadge` in `src/lib/owns-no-badge.ts`, server
  only) reads the workspace's entitlement with
  `featureState(…, { strictAbsent: true })`: Buildbase fails open, so only
  `granted` counts. With no composed answer (no `standing` and no plan) it's
  null, and nothing is sold. Keep `featureState` out of client code: it would
  bundle the SDK into the editor.

## Help (`/help`, `/help/[guide]`)

- **Public.** `src/app/help/` sits outside `(app)`, with its own header
  (logo, "Help", outline "Dashboard"); it calls neither `requireUser()`
  nor `getUser()`. Don't move it under `(app)`: that layout asks for a
  session.
- **Guides are `docs/help/*.md`**, imported as text at build time
  (`'*.md'` under both `webpack` and `turbopack` in `next.config.ts`, types
  in `src/markdown.d.ts`). Nothing reads the disk at run time (the Worker
  has none). A new guide is listed by hand in `src/lib/help-guides.ts`
  (`SOURCES`, in list order); `src/lib/help.test.ts` fails while a file is
  missing there, a guide has no `#` title, first paragraph or "If something
  goes wrong" section, or a link to another guide or heading is broken.
- **Some guides show only where what they're about is on** (`guideShown` in
  `src/lib/help-docs.ts`): `ai-agents` with `agentsOn`. The app's Help
  and the copy on levuche.com both go by it. Use it for a guide on anything
  that waits behind a switch: a guide merged into dev is on the live site with
  the next release. Never link to one from a guide that always shows.
- **No tables in a guide**: the reader below knows none, so a table shows as
  one line with bars in it. Use a list.
- **Reader** `src/lib/help.ts` (no dependency): headings, paragraphs,
  lists, strong, emphasis, code, code blocks, links. It builds a tree that
  `src/components/help-markdown.tsx` draws as React elements, never
  `dangerouslySetInnerHTML`; HTML in a file is shown as words. Links open
  only for https, `other-guide.md` (→ `/help/other-guide`), `#heading` and
  `/app-path`; anything else keeps its words and loses the link. Straight
  quotes become curly ones outside code. The file's `#` is the screen's h1
  (`text-title`), `##` is h2 (`text-section`), `###` h3 (`text-item`).
- **"If something goes wrong" entries** quote the screen's own words and
  say where people see them. "Own domains aren't open" read as if no one
  could buy one, while /pricing sells it (17 Dec 2026); the entry now says
  it shows only where own domains aren't set up, not on app.levuche.com.
- **Pictures in guides**: a line that is only `![words](pictures/name.png)`
  (lower-case, hyphens, PNG) is a picture, drawn as a bordered `<img>` from
  `/guide-pictures/name.png` at 1280x800 (`PICTURE_SIZE`), lazy, with
  `data-guide-picture`; any other image line stays words. Search leaves
  pictures out. `help.test.ts` fails while a named file is missing from
  `public/guide-pictures/`, isn't 1280x800, or sits there unused.
- **Taking them**: `e2e/help-pictures.spec.ts` (desktop project, not on
  previews) makes two pages and saves each screen at 1280x800, light, in
  `test-results/help-pictures/`; CI keeps that folder as the `help-pictures`
  artifact for 14 days. This sandbox can't download artifacts (the blob
  host is refused) or install Playwright's browser, so push the guide work
  on a `docs/` branch: the CI job **Guide pictures branch** then puts the
  pictures on `guide-pictures/<branch>` (pictures only, one commit, force
  pushed, ignored by CI). `git fetch origin guide-pictures/<branch>`, then
  `git show FETCH_HEAD:<name>.png > public/guide-pictures/<name>.png` for
  each name the guide uses, then add the picture lines. Put a picture line
  at column 0 after the step it shows, as `own-domain.md` does, with an
  empty line after it, or Prettier joins the next step onto it. Stats and
  Answers pictures need data: the spec's third test writes made-up visits
  to the stand-in stats (`/e2e/stats`) and answers straight into the local
  D1, as `stats.spec.ts` and `answers.spec.ts` do. Stats opens on 30 days,
  so it uses `?range=7`.
- **When the screens change, retake every picture and reread the words**:
  after the app shell redesign (#839) the old pictures showed the top-bar
  layout, and guides still sent people to "your name, top right" and the
  account menu for AI agents. Now the page's places, Your pages, AI agents,
  Help and your name (the account menu) are in the side menu; on a phone,
  the tab bar and More. Grep `docs/help` for the old places after any
  layout change.
- **Example previews in pictures**: they draw from the dev website's
  `/examples/*.jpg`, which is behind team sign-in in CI, so the spec takes
  those files from levuche.com (`page.route`); without that the picker
  shows broken-picture icons.
- **Marking what to press**: `mark(page, selector, badge?)` rings the first
  match in the brand colour (`--lv-primary`), with a numbered badge when the
  guide's steps refer to it; `unmark(page)` after the picture. Mark the
  one part a step names (a button, a card), never the whole screen.
- **On levuche.com too** (#469): `scripts/sync-help-docs.mjs` copies the
  guides into Buildbase Docs, folder `guides`, after each deploy (jobs
  `help-docs-dev` and `help-docs` in `deploy.yml`; setup in
  `docs/DEPLOY.md`). The pure part is `src/lib/help-docs.ts`: order from
  `SOURCES` (read as text, since help-guides.ts imports `.md`), the `#`
  title taken off (it's the doc's title), front matter `order`, `kind`,
  `appVersion` (website docs/DOCS.md), `x.md` → `/docs/guides/x`, `#id` →
  `#md-id` (the website prefixes heading ids), app paths → the app's own
  URL, pictures uploaded once per file version as `help-<name>-<sha>.png`.
  It only changes docs tagged `synced`, never deletes, skips a slug taken
  in another folder (doc slugs are the org's, not the folder's) and leaves
  out `ai-agents` where agents are off. Words are copied, never edited: a
  guide's wording change reaches the website on the next deploy, so keep
  "coming soon" true in the guide itself. Doc API notes: `POST /api/docs`
  takes only a title (draft, random slug), so slug, folder and text go in a
  PATCH; a published doc's slug and folder can't change; lists answer the
  doc's `folder` populated and filter with `filter={"folder":"<id>"}`.
  **A doc's `tags` come back empty for the `synced` tag** (it isn't public):
  the tag is saved, and `filter={"tags":"<tag id>"}` finds the doc, but a
  read of the doc shows `tags: []`. The copy went by `tags` and so skipped
  every guide as "written by hand" from 7 Dec to 23 Dec 2026, in dev and
  production, and no guide was ever updated. It now asks for the tagged
  docs by that filter (`isSynced`, tested). When a deploy's copy says
  "skip ... written by hand" for a guide the copy made, check that filter
  first. A way to tell a hand edit: the copy's own docs had `updatedAt`
  within a second of `createdAt` until that fix.
- **Search** `searchGuides` matches every word against the starts of words
  (title 3, summary and headings 2, the rest 1), ignoring case, accents and
  apostrophes. `HelpSearch` (client) filters as you type and keeps
  `?q=` in the address with `history.replaceState`; without JavaScript the
  same box is a GET form and the server filters by `?q=`. The count line
  is `role="status"`; the list is `[data-help-guides]`, each card a
  stretched link inside an h2.
- **Links from screens**: `<GuideLink guide="…" />`
  (`src/components/guide-link.tsx`, client), a quiet "Help" button whose
  name is "Help: <guide title>". Sites list and Make a site → `sites`, Home and
  Settings → `sites`, editor → `editing`, publish → `publishing`, New
  policy and a policy's screen → `policies`. A new screen with a guide adds
  one. A new guide's words must not match an existing search test in
  `e2e/help.spec.ts` (such as "older version", which expects one guide).
- **Help opens in place** (owner, 30 Nov 2026: "moving to other pages for
  help is not a good idea"). `HelpPanelProvider` (`src/components/
help-panel.tsx`) wraps the `(app)` layout with `GUIDE_TITLES` (slugs and
  titles only: whatever this layout passes is sent with every screen) and
  draws one `<dialog data-help-panel>`. The guides themselves come from
  `/help/guides.json` when the panel first opens, or when a pointer reaches
  a Help link (`fetchGuides`), and stay for the visit; meanwhile
  `[data-help-waiting]`, and an alert with "Try again" when they don't
  load. From
  Tailwind's `lg` (64rem) it's a side panel at the right under the header,
  opened with `show()` so the screen beside it still works; below `lg` a
  full-screen sheet opened with `showModal()`. Both close with "Close help"
  or Escape (the side panel handles Escape itself, inside the panel) and
  give focus back to what opened them; each view focuses its h2 title.
  `GuideLink` and the account menu's Help call `useHelpPanel().openHelp()`
  on a plain click and stay real links to `/help…` for a new tab. In the
  panel, links to `/help` or `/help/<slug>#place` swap the view, links to
  an app path navigate and close it; `HelpSearch inPanel` leaves the
  address alone and its cards are h3; `HelpMarkdown headingLevel={3}`
  moves a guide's headings down one. The public `/help` pages stay for
  people signed out and for links shared elsewhere.
- Writing a guide: the voice of the others (plain, short, second person,
  steps, then "If something goes wrong" quoting the screen's own messages).
  Name buttons exactly as the screen does, in bold. Only features that are
  on `dev`. Pictures or recordings of the steps are still to come (#37).

## Analytics events (#166)

The editor's steps go to Google Analytics through the Buildbase SDK's
`track()`, as the creator's cookie choice allows. Names and props live in
`src/lib/editor-events.ts` (listed in docs/FUNNEL.md); props are kinds,
counts and size buckets only, never page text, links, names or emails.

- Client code: `useTrackEvent()` (`src/hooks/use-track-event.ts`) gives a
  stable `send(name, props)` that never throws. Call it after the action
  succeeded, not before.
- An action that redirects with `?done=` is tracked on the page it lands
  on: `<TrackOutcome workspaceId done>` maps it with `outcomeEvent()`
  (publish, rollback, preview link). `useTrackOnce` keeps it to once per
  tab, so a re-render or reload doesn't send it again.
- `useActionState` forms send in an effect on `[state]` when the state
  carries `said` (handle, short link). `<TrackedSubmit event>` sends on
  press for an action that returns nothing to read (taking a page down).
- A new step: add its name to `EditorEvent`, send it after success, add a
  line to docs/FUNNEL.md.

## Selling words (`src/lib/selling-copy.ts`, #194)

- Every selling string a creator or buyer reads lives there, word for word
  from the selling boards (design PR #42: StartSellingFlow, SaleCardFlow,
  BuyerPreviewFlow, BuyerJourneyFlow, SellingPublishFlow, PackLockFlow).
  Don't write selling words in a component; add them there and import.
- Placeholders on the boards (`$[PRICE]`, `[FEE]%`, `[Section]`) are
  function parameters: prices from the product, fees from `feeSplit`. No
  money number in the file; the test fails on one (`$1`, `5%`).
- Exports: `CREATOR_SELLING_WORDS`, `BUYER_SELLING_WORDS` (banned words and
  "pack" checked), `STAFF_SELLING_WORDS` (/staff, may say Buildbase),
  `STRIPE_AGREEMENT_SENTENCE` (the one exemption). Codes: `SELL_STATES`
  (the section's four states, typed as ui's `SellState` since ui 0.12.0),
  `BUY_STATES` (/buy), `SELLING_GATES` (a new gate needs its Needs a fix
  words or the test fails).
- Wording the boards' agent wrote and the owner hasn't read yet is listed
  in the file's top comment (Start selling step titles; Needs a fix for
  selling-off, holder-missing, sell-kind; payouts paused; can't check).
  Change it there when the owner answers.
- Seen on the live selling screens (23 Dec 2026), and why the words are
  as they are:
  - A product's files list (Buildbase's `SellerFiles`) is the page's
    whole file library, so one product lists another's file; only a
    release is the product's own (`seriesFor`). The app can't filter that
    list, so `productsTable.sheet.filesLead` and the Selling guide say it.
  - The first product step is done only by a product on sale (published
    or unlisted), so a page with drafts still reads "Add your first
    product". Its body says a draft doesn't count; the title is one of
    the owner's to change.
  - A table's search hint must show whole in the search box: keep it no
    longer than the products hint (the test checks the orders hint).

## @levuche/ui 0.12.0: what changed for the app

- `SellState` is `idle`, `sold_out`, `unavailable`, `not_taking_orders`
  (no `sending` or `error`); `SellLabels` is `soldOut`, `unavailable`,
  `notTakingOrders`. `SELL_STATES` is checked against it.
- A creator's page sells items only (`sell` is `ItemSell`), and the buy
  press is a plain link: a selling block needs `buyHref`
  (`/buy/<section>`) or it shows "Not on sale right now". Nothing may read
  `data-sell` any more. `BuyRender` takes `sell: ItemSell` and `href`. The
  app draws no buy link yet (no `/buy` route), so nothing passes
  `buyHref` today: whoever adds `/buy` must pass it on the live page.
- `cleanPageBackground` always returns a pattern's `move`; `design.ts`
  already handles it.
- The ui `when`, `panel` and `control` setting hints now ship (see
  Editor). `choiceControl` reads only the app's own control names, so a
  ui hint of `menu`, `tiles`, `slider` or `chips` falls back to the app's
  own rule.
- Moving the pin: `npm install` alone keeps the old git commit in
  `package-lock.json`, so install the tag by name
  (`npm install "@levuche/ui@github:Levuche/ui#vX.Y.Z"`) and check
  `node_modules/@levuche/ui/package.json`. The package has no
  `CHANGELOG.md`; read ui's on GitHub at the tag (`gh api` on
  `repos/Levuche/ui/contents/CHANGELOG.md?ref=vX.Y.Z` with the raw
  Accept header).

## @levuche/ui 0.13.0: what changed for the app

Its CHANGELOG's "An app must change", and where the app does each (5 Dec
2026, `chore/ui-0.13.0`; tests in `src/lib/ui-0-13.test.ts`):

- Stricter `isSafeHref`, `cleanPhone` (a country code is needed) and
  `isSafeColor`/`isEventTime`: `blockProblems` already calls them, so
  Publish names what the page would now leave out.
- Text lengths and kinds: `textLimit` and `contactKind` read the field's
  own `maxLength` and `kind` (above). The editor, save action, Publish and
  agents all go through them.
- A required field that doesn't show isn't asked for: `readFields` asks
  ui's `settingShown` (with the block's defaults, and the values beside a
  list or group for `../name`), so a picture marked "Only decoration"
  publishes with no description.
- `socialCardProblem` asks ui's `socialCardNeedsLink` (a pasted profile
  link or a Mastodon `name@server` needs no address); `appBadgeProblems`
  names a badge whose link isn't the app's page in its store
  (`isAppStoreLink`), which ui leaves off the page.
- `hideFromSource` (Message button) and `defaultOpen` (FAQ) became
  `appOnly`: `readyProps` reads only registry settings, so a saved
  `hideFromSource` is dropped, and `withOpenQuestion` turns a saved
  `defaultOpen: n` into `open: true` on question n (one past the last
  opens the last).
- Not in the list, done too: a calendar's secret iCal address is refused
  at Publish (`isPrivateCalendarAddress`, in `section-links.ts`), since ui
  now draws nothing for it.
- The no-script test's `KNOWN` list is empty: Profile's word ring,
  Message button, Booking page and Tickets all work with no script now.
  The sample page leaves out social `icon`s so ui draws each platform's mark.

## Decisions the owner made (keep them)

- The app uses the product scale (20/17/15 px), not levuche.com's page
  scale (app#62).
- For creators, not developers (30 Nov 2026, app#91): three tabs not a side
  menu; one Settings screen with four rows in view and the rest under
  More; Home shows status, one next step and the link; land in the editor
  after making a site; creators' words ("page", "section", "Update your
  page" after the first publish). Phone preview on the right of Home (#73).
- Words on screen (30 Nov 2026): a creator has **pages** made of
  **sections**. Never show "site" or "block" to a creator: not in buttons,
  headings, errors, page titles or the help guides (`docs/help/`). Code,
  routes (`/sites/…`), tables and the `sites` guide slug keep their names.
  Staff screens (`/staff`) and the visitor-facing "Site policies" nav keep
  "site". Before you push, check with
  `grep -rnE "\b([Tt]his|[Tt]he|[Aa]|[Yy]our|[Aa]nother|[Ee]ach|[Nn]ew|[Oo]ne) (site|block)s?\b|\b(Site|Block)s? name|(site|block)’s" src --include=*.ts --include=*.tsx`
  and read what's left: comments, `/staff/` and "the sites you link to"
  (other websites) are fine. e2e makes a page with `getByLabel('Page name')` and
  `getByRole('button', { name: 'Make the page' })`.
- Editor: sections open in place with their actions inside, one Add
  sidebar (a centred sheet until 1 Dec 2026), Remove with Undo instead of a confirm, Publish as a sheet, a phone
  bar (30 Nov 2026, app#93); a segmented screen switch and the preview in
  view while settings scroll (#73); edit in place on the preview (#74).
- Don't redesign Buildbase screens (account, teammates, billing); open them.

## Checking your change

`npm run check`, `npm test`, `npm run e2e:build && npm run e2e`, then on
app-dev after merge: phone and desktop, light and dark, signed in
(`levuche-live-check`). **A browser test that fails only on a
phone is not "a flake" until its cause is known** (23 Dec 2026): `[phone]
view.spec.ts` "someone off the page sees nothing" failed with
`page.goto: net::ERR_ABORTED` because the app itself sent the page back to
one left half loaded (docs/AUTH.md, `src/lib/read-session.ts`); a real bug
for people, found by logging every navigation of the page in the test for
one CI run (`page.on('request')` with `isNavigationRequest()`, and
`requestfailed`). CI's traces can't be fetched from a cloud session, its
job logs can, and `console.log` in a test shows there. **Keep a test under
about 25 s on a phone**: the limit is 30 s, a page's setup alone takes
about 15 s there, and a test at the limit fails at a different step each
time (the two long Publish tests, split in two each on that day). Test hooks: `data-save`, `data-editor-block`,
`data-preview-screen`, `data-status`, `data-overview-preview`,
`data-setting`, `data-sharing`, `data-share-preview`, `data-search-state`
(`e2e/sharing.spec.ts`), `data-guide`, `data-guide-link`, `data-help-guides`,
`data-link-menu`, `data-pasted-notice`, `data-site-places`, `data-place`, `data-tab-bar`, `data-more-sheet`,
`data-first-steps`, `data-step`, `data-next`, `data-editor-bar`, `data-open-publish`,
`data-open`, `data-sheet`, `data-next-step`, `data-section`,
`data-section-picker`, `data-section-group`, `data-section-preview`, `data-section-drawing`,
`data-add-after`,
`data-settings`, `data-setting-row`, `data-more`, `data-live-link`,
`data-share`, `data-tag-links`, `data-share-own-picture`, `data-site-icon`,
`data-bar-color` (C17). Paste in e2e by
dispatching a `ClipboardEvent('paste')` with a `DataTransfer`
(`e2e/paste-link.spec.ts`): headless Chromium doesn't paste on Ctrl+V.

Settings' rows are closed `<details>`, and Chrome doesn't run a
transition inside one until it opens (a `SiteSettingButton` turning on is
one). `e2e/a11y.ts` waits only for animations on what's drawn
(`checkVisibility()`), or it would wait forever (app#91).

Unit tests that need `@levuche/ui` (it ships `.ts`/`.tsx` with imports
without extensions, which node can't load from node_modules) import
`../test/load-ui.ts` first and then the code under test with `await
import(...)`; `src/test/ui-hooks.mjs` compiles ui's files with the
TypeScript already installed (`paste-link.test.ts`, `page-layout.test.ts`).
App files imported that way use relative `.ts` imports (`blocks.ts` now
imports `./site.ts`). A test that draws one of the app's own `.tsx`
components imports `../test/load-app.ts` instead (`app-hooks.mjs` also
compiles them and finds `@/…`), and reads the HTML from
`renderToStaticMarkup` (`settings/folded.test.ts`). Copy tests: grant `clipboard-read`/`clipboard-write`
and scope the status to `getByRole('region', { name: 'Your link' })`
(`e2e/sites.spec.ts`). `CopyAddress` empties its status line before
saying "Copied." so a second press is heard (app#79).

## @levuche/ui 0.30.0: what changed for the app (#1223, #1245, #1189)

- **Players play on the live page** (ui#495). Nothing to switch on: ui's
  `PlayFrame` draws a `<details>` and an `<object>` wherever there is no
  script. The app's part was its copy of the no-script check
  (`src/test/no-script.ts` now lets an `<object type="text/html">` pass
  when ui's `playsInPage` knows its address), `linkRowHref` (a player that
  plays there keeps its own look with no cover too, it used to become a
  link row), the words (help guide, `on_live_page` in the agents' section
  catalog, comments) and `docs/ANALYTICS.md` (plays aren't counted).
- **Amazon Music** (ui#498) is a `LINK_BLOCKS` player like Deezer: a pasted
  album, song or playlist link from any of its twelve country sites adds
  `amazon-music-embed`; an artist's page or a podcast stays a link
  (`paste-link.test.ts`). A new player section touches, in order:
  `LINK_BLOCKS`, `PLAYER_BLOCKS` and `LABELS` (`blocks.ts`), `PLAIN_BLOCKS`
  (`page-blocks.tsx`), `PLAYERS` in `paste-link.ts`, `section-links.ts` and
  `page-overlays.ts`, `GALLERY_PAGES` (`section-help.ts`, once levuche.com
  has its page), the origins lists (see `app-sites`, Security), and the
  samples in `no-script-sections.test.ts`, `section-links.test.ts`,
  `retired-sections.test.ts`, `editor-players.test.ts` and
  `e2e/section-settings.ts`. Left out of `LINK_BLOCKS`, a Media pack section
  counts as not offered and `section-menu.test.ts` fails: a ui bump that
  adds a pack section can't merge without deciding to offer it or name it
  there.
- **One set of screen widths** (#1189): `GRID_BREAKPOINTS` is 48 and
  64 rem, so the grid's tablet starts at 768 px and its desktop at 1024 px
  (they were 672 and 896), and item counts switch at the same widths.
  `DESKTOP_PAGE_WIDTH` follows by itself; `SCREEN_WIDTHS` in
  `sites/src/pictures.ts` is a copy that `screen-widths.test.ts` holds to
  ui's. A page narrower than 1024 px under Design, Page width now shows
  its Tablet arrangement on a computer (the board and `set_design`'s
  `width_note` say so, both from `DESKTOP_PAGE_WIDTH`).
- `e2e/render-check` drawings change with every ui bump that moves markup:
  run it with `UPDATE_DRAWINGS=1` (it needs no browser, only the local
  stack) and commit the drawings with the bump.

## @levuche/ui item layouts (ui#279): what changed for the app

ui dev's list layouts (8 Dec 2026, `chore/ui-item-layouts`; tests in
`src/lib/item-layouts.test.ts`) retire `columns` on `testimonials`,
`image-grid`, `reel-grid`, `pack-grid` and `top-picks` for seven settings
(`itemLayout`, `perPhone`, `perTablet`, `perComputer`, `peek`, `arrows`,
`dots`). Their fields come with each block's panel, so the editor offers
them with nothing added. A page saved before keeps its grid because
ui's `withItemLayout(type, props)` runs in three places in `blocks.ts`:
`readyProps` (every drawn page, live versions included), `savedProps`
(the next save writes the item layout instead of `columns`) and
`withSavedLayouts`, which the editor page runs on the sections it loads.
`db.ts` stays free of @levuche/ui (`db.test.ts` runs without its loader),
so a raw read (agents' `get_section`) can still show `columns`.
`choiceControl`'s row of buttons may hold up to six numbers, for the
counts per screen.

### Push notifications need `/push-sw.js`

Enable under Notifications (Buildbase's settings window) registers
`/push-sw.js` on the app's own origin; the SDK ships the script but doesn't
serve it. `src/app/push-sw.js/route.ts` answers it from the SDK's
`PUSH_SERVICE_WORKER_SCRIPT`: never paste a copy into `public/`, and never
redirect that address (browsers refuse it). Tests: `e2e/app.spec.ts` (a
browser registers it) and `e2e/deployed/app.spec.ts` (after each deploy).
Which events push is set in the Buildbase console, not here.

### The notification bell

`src/components/notification-bell.tsx`, in the shell's top bar on every
signed-in screen, always right before Publish (before the slots in the
editor, which brings its own Publish; hidden there under 384 px, where the
editor's buttons need the room). The button is ours, the list is
Buildbase's `NotificationInbox` with no `workspaceId`, so it holds every
notification for every page the person is on. Don't use the SDK's
`NotificationBell`: its `title` isn't a `Tip`. What Buildbase sends is in
the list whether or not email or push delivered it; sign-in codes never
are. `notificationTarget` (`src/lib/notification-link.ts`) says what a press
opens: Buildbase's own `/settings/billing` isn't a screen here, so it goes to
Settings > Payment (from a push, `BILLING_REDIRECTS` sends it to Your
pages). An address on this app opens in it, and one sent without a link
opens the screen in `SCREENS` for its event: a new kind that a creator acts
on gets a line there. A push opens what Buildbase puts in it, never
`SCREENS`: for a sale or a booking that is `terms.sellerScreens` in
Buildbase's Selling settings (`order`, `booking`, `request`), one address
each with `{workspaceId}` and `{orderId}`. The live connection needs Buildbase's `wss:` host in
`connect-src` (`next.config.ts`); without it the list still refreshes each
minute. Its look is fix 11 in `globals.css`. Tests: `e2e/notifications.spec.ts`, with `POST /e2e/notifications` on
the stand-in Buildbase.

### Stripe's estimate and the fee example have defaults in code

Read Stripe's estimate with `stripeEstimateFor(env.STRIPE_FEE_ESTIMATE)`
and the Start selling example with `exampleSaleFor(env.SELLING_FEE_EXAMPLE)`,
never the bare `read…` helpers. Production sets neither variable (owner,
15 Dec 2026: they rarely change, so they live in code), and a bare read
there left the sale card with no lines (`no-fees`) and Start selling saying
the fee can't be shown. The defaults are `STRIPE_ESTIMATE_DEFAULT`
(`fees.ts`) and `EXAMPLE_SALE_DEFAULT` (`fee-example.ts`); a deploy's
setting still wins.

## When you learn something

Add layout decisions and traps here in the same PR (see `levuche-skills`).
