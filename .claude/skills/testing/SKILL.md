---
name: testing
description: How Levuche code is tested and what CI runs - Playwright e2e with axe in app and website (desktop and phone projects, the stand-in Buildbase, preview runs, Access headers), node --test unit and D1 tests in the app, Vitest in kit, ui's plain specs, gallery e2e and Storybook story tests, Lighthouse and indexing checks on the website, and the test-writing lessons we learned. Use before writing or fixing a test, when a check fails, or before saying something is tested.
---

# Testing

> Shared skill. Canonical copy: `Levuche/design` `.claude/skills/testing/`.
> Change it there too (see `levuche-skills`).

Official docs: Playwright `https://playwright.dev/docs/intro`, axe
`https://github.com/dequelabs/axe-core-npm`, Vitest `https://vitest.dev`,
Storybook test `https://storybook.js.org/docs/writing-tests`, Node test
runner `https://nodejs.org/api/test.html`.

Never skip, disable or loosen a test to get green. Fix the cause or say
why it can't be fixed.

## What each repo runs

| Repo      | Local                                                                         | CI jobs                                                                      |
| --------- | ----------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `app`     | `npm run check`, `npm test` (node --test), `npm run e2e:build && npm run e2e` | Check and build, End-to-end tests, Preview e2e                               |
| `website` | `npm run check`, `npm run build && npm run e2e`                               | Check and build, End-to-end tests, Search indexing, Preview e2e + Lighthouse |
| `ui`      | `npm run check && npm run build`, `npm run test:e2e`, `npm run test:stories`  | Check and build, End-to-end tests, Storybook tests                           |
| `kit`     | `npm run check` (lint, Prettier, typecheck, vitest)                           | Check and test (+ pack has no secrets)                                       |
| `design`  | none; the PR checklist                                                        | none                                                                         |

First time: `npx playwright install --with-deps chromium`. Where Chromium
won't install, push and read CI. Prettier checks Markdown too.

Without `node_modules` (installing needs the owner's yes in a new session),
a global `prettier` fails in app, ui and website: their `.prettierrc` loads
`prettier-plugin-tailwindcss`. Check with
`prettier --no-config --semi --single-quote --tab-width 2 --trailing-comma es5 --print-width 80`
and say that Tailwind class order wasn't checked. Kit's config has no
plugin.

## App

- Unit: `node --test "src/**/*.test.ts" "sites/**/*.test.ts"` with
  `node:test` and `node:assert/strict`, beside the code. Node strips types,
  so tested files use relative `.ts` imports and no Next.
- D1 tests apply all migrations to a throwaway local database
  (`wrangler d1 migrations apply DB --local --persist-to <tmp>`, then
  `getPlatformProxy`).
- e2e: **`npm run e2e:build`** (not `build`; CONTRIBUTING is wrong) loads
  `e2e/e2e.env` (made-up values) so sign-in goes to the stand-in Buildbase
  `e2e/mock-buildbase.mjs` (:3101); app on :3100.
- Sign in by setting the cookie: `signInAs(page, 'e2e-<uuid>')` (each spec
  defines its own copy; there is no shared helper file); any
  `e2e-` session is a new creator with no sites; `e2e-staff` is staff.
  Helpers on the mock: `POST /e2e/members`, `POST /e2e/paid`.
- Against a preview: `E2E_BASE_URL=<preview> npm run e2e`; mock-only specs
  start with `test.skip(Boolean(process.env.E2E_BASE_URL), …)`.

## Website

- e2e needs `npm run build` first (seed content, no Buildbase). Import
  `test`/`expect` from `./fixtures` (adds Access headers for the site under
  test; the fixture callback is named `provide`, because the hooks lint
  rule mistakes `use` for a hook).
- Tests check structure and behaviour, not copy (copy comes from
  Buildbase). Tests that need Buildbase must check the same config the site
  checks (`isAuthConfigured`), or they fail where vars are missing.
- `/ui` gallery is what `components.spec.ts` tests.
- Lighthouse on previews: `/`, `/pricing`, `/blog`, 3 runs, performance,
  accessibility and SEO ≥ 0.9. Indexing: `scripts/check-indexing.mjs`.

## ui

- Plain specs (no browser, `renderToString`): every block with every
  setting must render, write its `data-block`, and **every setting must
  change the HTML**; edit marks on every visible creator part; privacy and
  words in six languages. Quick loop: `npx playwright test --project=desktop`.
- Browser e2e against the built gallery on desktop, tablet, phone.
- Story tests (`npm run test:stories`, Vitest browser mode): every story
  renders, its play function passes, axe fails on any violation. Helpers:
  `expectTapSize(el)`, screens, themes, languages.
- Details in the ui repo's `ui-blocks` skill.

## Accessibility in every repo

`e2e/a11y.ts` `expectNoA11yViolations(page, include?)`: axe tags wcag2a,
wcag2aa, wcag21a, wcag21aa, wcag22aa; fails on serious and critical. Wait
for a non-empty title first. The website excludes `.saas-os-ui` (the
Buildbase widget), so nothing Buildbase draws, the cookie banner included,
is checked; test anything of ours inside it with its own axe call. axe counts opacity, so a button caught in its 150 ms
fade from `disabled:opacity-60` fails colour contrast (app#46): wait for the
control to be enabled, or for `document.getAnimations()` to finish, before
running axe.

## Writing good tests (lessons)

- Prefer roles and labels with exact names:
  `getByRole('heading', { name, level: 1 })`, `{ exact: true }` where the
  editor shows similar "Add …" buttons.
- Next's route announcer is also `role=alert`: scope alert queries to the
  form.
- Copy uses curly apostrophes; match `’`. `hasText` is case-insensitive:
  anchor patterns ("Unpaused" matched "Paused").
- After pressing Publish, wait for the result before the next step.
- Read `Set-Cookie` with `response.allHeaders()`, not `headers()`.
- Clipboard: `context.grantPermissions(['clipboard-read', 'clipboard-write'])`
  before reading `navigator.clipboard`; the app's copy test is in
  `e2e/sites.spec.ts`.
- Wait for the checkout page before pressing Pay in the buy test.
- No sideways scroll at phone, tablet and desktop is a tested rule.
- No test sends a real message, sign-up or payment, or reaches a real
  service.
- Before axe, wait for the state you mean to check. axe skips disabled
  controls, so a button still off while a request runs isn't measured, and
  one that has just turned on is mid-fade. The app's sign-in button is off
  ("Signing in…") until Buildbase's session check answers, which on a
  preview comes over the network: wait for `toBeEnabled()` first (app#46).
- A check that passes "on the second try" is a bug, not a flake: CI retries
  twice and prints `(retry #1)`, so grep the job log for `retry #` to find
  the ones that retries hid.

## Reading a failed check

Open the job log: the app's Preview workflow runs the e2e in the job
"Preview link", step "Run the end-to-end tests on the preview"; axe's
failures are printed there as JSON (rule and nodes). The app's workflows
upload no artifacts, so the traces Playwright keeps on failure are lost
with the runner; to see one, reproduce locally (`npx playwright
show-trace`) with the same project (`--project=phone`). A re-run job's
first attempt is at `actions/runs/<id>/attempts/1/jobs`. A Dependabot PR failing `npm ci` with "Missing
… from lock file": merge `dev` in, `npm install`, commit the lock.

## When you learn something

Add the lesson under "Writing good tests" in the same PR (see
`levuche-skills`).
