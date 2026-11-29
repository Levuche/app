---
name: levuche-map
description: Map of the whole Levuche product - what each of the five repos does, which address and Worker it serves, how they depend on each other, what is Buildbase's and what is ours, where the plan and milestones live, and which skill to read next. Use first when you start any Levuche task or don't know which repo or file a change belongs in.
---

# Levuche map

> Shared skill. Canonical copy: `Levuche/design` `.claude/skills/levuche-map/`.
> Change it there too (see `levuche-skills`).

Levuche turns a creator's link in bio into a page (and later a shop) at
`<handle>.levuche.page`. One page costs a $9 one-time add-on.

## The five repos (all public, org `Levuche`)

| Repo      | What it is                                                                                                                         | Serves                                                                                       | Default |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | ------- |
| `website` | levuche.com marketing site: home, pricing, blog, docs, legal, contact                                                              | `levuche.com`, `dev.levuche.com`                                                             | `dev`   |
| `app`     | the creator app: sites list, overview (dashboard), page editor, publish, staff; plus the `sites/` Worker                           | `app.levuche.com`, `app-dev.levuche.com`; `*.levuche.page`, `sites-dev.levuche.com/<handle>` | `dev`   |
| `ui`      | `@levuche/ui`: creator page blocks, `--site-*` tokens, editor-in-place (`EditMode`, `BlockFrame`), Storybook                       | `storybook.levuche.com`                                                                      | `dev`   |
| `kit`     | `@levuche/kit`: product theme `--lv-*`, `cn`, Buildbase config, shared session cookie, form forwarding, referral, tracking helpers | nothing (a package)                                                                          | `dev`   |
| `design`  | brand, logos, tokens source, design boards, and the shared skills                                                                  | nothing                                                                                      | `main`  |

Dependencies: `app` and `website` install `kit` and `ui` from **git tags**
(`github:Levuche/ui#vX.Y.Z`). Both packages ship TypeScript source, so the
apps list them in `transpilePackages` and add an `@source` line so Tailwind
sees block classes. Change a block or the theme in `ui`/`kit`, never in an
app or `node_modules`.

Known drift (check before relying on it): the app pinned `@levuche/ui#dev`
from app#74 (app#77 shipped that to production on 2026-11-29); ui 0.6.0 is
the release to repin it to, before the next app release. The website is on
`ui#v0.2.0`; both on `kit#v0.2.0`. Read the real pin with
`git show origin/dev:package.json | grep levuche`.

## Buildbase vs ours

Buildbase (`buildbase` skill) gives sign-in, accounts, workspaces (one
workspace = one creator site), members and roles, billing (Stripe), content
(the website's copy, blog, docs, legal), forms, tracking tags, the cookie
banner and web analytics. **Use it before writing our own.**

Ours: the landing page, the site overview, the page editor, publish and
versions, levuche.page rendering, handles, reports and moderation, and
later inbox, short links and custom domains.

## Where to start a task

1. Read the issue and its milestone. Plan: `Levuche/app#45` (release plan)
   and `#36` (app plan). Milestones R1 Launch → R2 Polish → R3 More pages
   and stats → R4 Selling and extras. Finish R1 first; no new features into
   a release under way. Website launch checklist: `Levuche/website#83`.
2. Read the repo's `CLAUDE.md`, README "Start here", then its `docs/`
   (app: AUTH, BRANCHES, DATABASE, DEPLOY, SITES; website: BUILDBASE,
   BRANCHES, DEPLOY, TESTING; kit: RELEASING).
3. Read the skills for the job (table below). Project notes from earlier
   work may be in `/mnt/project-files` (task notes, status, owner steps);
   treat them as claims to check.

| Job                                           | Skill                                                     |
| --------------------------------------------- | --------------------------------------------------------- |
| Anything people see (copy, logo, look)        | `levuche-brand`, `levuche-design-system`                  |
| Dashboard / editor screens                    | app `app-editor-dashboard`                                |
| Creator pages on levuche.page                 | app `app-sites`, ui `ui-blocks`                           |
| Database, migrations, uploads, moderation     | app `app-data`                                            |
| Sign-in, accounts, buying the add-on          | `levuche-sign-in-billing`, `buildbase`, `stripe-checkout` |
| Tags, analytics, cookie banner, CSP hosts     | `google-analytics`                                        |
| Workers, domains, D1, R2, secrets             | `cloudflare`                                              |
| Branches, PRs, checks, merging                | `github`, `levuche-release`                               |
| Proving it works on the real site             | `levuche-live-check`                                      |
| Next.js and OpenNext specifics                | `nextjs`                                                  |
| Tests (Playwright, axe, node test, Storybook) | `testing`                                                 |
| Website pages, content, SEO                   | website `website-pages`                                   |
| Kit helpers and releases                      | kit `kit-package`                                         |
| Token or brand asset changes                  | design `design-tokens`                                    |

## Who does what

- Agents: code, docs, PRs, reading logs and consoles they're connected to.
- The owner only: merging (with the bypass box), GitHub settings and
  secrets, Cloudflare dashboard (DNS, tokens, Access, R2 card), Worker
  secrets, Buildbase console changes in production, Stripe live settings,
  real purchases. Say exactly what to click when you need one of these.

## When you learn something

If the map is wrong (a repo moved, a pin changed, a new Worker), fix it here
in the same PR (see `levuche-skills`).
