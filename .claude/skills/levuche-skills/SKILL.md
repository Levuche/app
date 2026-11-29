---
name: levuche-skills
description: How the Levuche skills work and the rule that keeps them growing. Read at the start of any task in a Levuche repo (app, website, ui, kit, design), and again before you finish, to update the skill that covers what you just fixed, learned or decided.
---

# Levuche skills: what they are and how to keep them sharp

> Shared skill. The canonical copy lives in `Levuche/design` at
> `.claude/skills/levuche-skills/`. Edit it there, then sync it (below).

Skills are the team's memory. A new session knows nothing about Levuche
except what is in the repo, so everything we have learned the hard way
(release steps, console-only settings, layout decisions, provider traps)
lives here, next to the code it is about.

## The rule: learn, write it down, in the same PR

Whenever you fix, decide or find out something another session could run
into, update the matching skill **in the same pull request** as the work.
That includes:

- a bug whose cause wasn't obvious (write the cause and the fix);
- a provider surprise (a setting, a permission, an error message and what
  it really meant);
- a decision the owner made about layout, design, copy or process;
- a step that only a person can do in a console (say so, and where);
- a check you had to run to prove something works live.

How to write it:

1. Find the skill whose description covers it (list below). If none does,
   add a section to the closest one; make a new skill only for a new kind
   of work.
2. Add it where a reader would look: under **Pitfalls** for traps, under
   the steps for process, in the tables for facts. One or two lines: the
   fact or rule, then why. Not the story of how you found it.
3. Fix or delete anything the change made wrong. A stale skill is worse
   than none.
4. Never write secrets, tokens, client secrets, account or client ids,
   personal names, emails or customer data. These repos are public.
   Name the setting and where it lives instead ("the client secret is a
   Worker secret, `BUILDBASE_CLIENT_SECRET`").
5. Mention the skill change in the PR description, under **What changes**.

## Where skills live

Every repo has `.claude/skills/<name>/SKILL.md`. Claude Code reads the
`name` and `description` of each one and loads the full skill when a task
matches, so the description must say **when** to use it.

**If your Skill tool doesn't list them, read the files.** A session that
starts above the repos (cloud sessions with several repos start in their
parent folder) gets each repo's `CLAUDE.md` but none of its skills in the
Skill tool, even while working inside the repo (seen 2026-11-29). Then read
`<repo>/.claude/skills/<name>/SKILL.md` with your file tools: this one,
`levuche-map`, then the ones the tables below name for the job. Sessions
that did this found what they needed in 5 to 200 seconds. A checkout on a
branch cut before the skills merged has no `.claude/`: read them with
`git show origin/dev:.claude/skills/<name>/SKILL.md`.

- **Shared skills** apply to every repo: the owner's ways of working and
  the providers we use. Their canonical copy is in `Levuche/design`
  (default branch `main`, no `dev`, no build), and each other repo carries
  an identical copy. The list is in `.claude/skills/shared.txt`.
- **Repo skills** start with the repo's name (`app-`, `website-`, `ui-`,
  `kit-`, `design-`) and live only in that repo.

### Changing a shared skill

1. Make the change in the repo you are working in (same PR as the work).
2. Copy it to `Levuche/design` too, in a `docs/<short-name>` branch and a
   PR into `main`. With the repos cloned side by side:

   ```sh
   ../design/scripts/sync-skills.sh --pull app   # copy app's shared skills into design
   ```

3. Once the design PR merges, other repos pick it up the next time a
   session runs the sync (`../design/scripts/sync-skills.sh` from design
   copies every shared skill into each sibling repo), in a `docs/` branch
   and a PR into `dev`. `--check` lists the copies that differ.

If two sessions changed the same shared skill, merge both changes by hand;
never drop someone else's lines.

## The skills

Shared (in every repo):

| Skill                     | Use it for                                                                  |
| ------------------------- | --------------------------------------------------------------------------- |
| `levuche-skills`          | This page: the learning rule and the index                                  |
| `levuche-map`             | Which repo, domain, Worker and service does what, and how they connect      |
| `levuche-brand`           | Name, logo, voice, copy rules, what the owner expects from writing          |
| `levuche-design-system`   | Tokens, type sizes, spacing, components, states, icon buttons, layouts      |
| `levuche-release`         | Branches, PRs into dev, releasing dev to main, tags, who merges             |
| `levuche-live-check`      | Proving a change works on dev and production before calling it done         |
| `levuche-sign-in-billing` | Shared sign-in across levuche.com and the app, the $9 add-on, checkout      |
| `buildbase`               | Buildbase SDK and console: environments, clients, add-ons, content, tags    |
| `cloudflare`              | Workers, OpenNext, D1, R2, routes, custom domains, tokens, Access           |
| `github`                  | Actions, rulesets, required checks, Dependabot, PR template, bypass merge   |
| `stripe-checkout`         | Stripe behind Buildbase: Managed Payments, logs, seller name, test buys     |
| `google-analytics`        | GA4 and Tag Manager through Buildbase Tracking & tags, consent, CSP         |
| `nextjs`                  | Next.js 16 app router on Cloudflare, CSP headers, server/client rules       |
| `testing`                 | Playwright e2e and axe, node and Vitest unit tests, Storybook, what CI runs |

Repo skills (only in their repo; each repo's `CLAUDE.md` lists them):

| Skill                  | Repo      | Use it for                                                     |
| ---------------------- | --------- | -------------------------------------------------------------- |
| `app-editor-dashboard` | `app`     | Overview (dashboard), page editor, publish screen, app layout  |
| `app-sites`            | `app`     | levuche.page Worker, creator page drawing, states, caching     |
| `app-data`             | `app`     | D1 tables, migrations, `siteStore`, pictures in R2, moderation |
| `website-pages`        | `website` | levuche.com pages, Buildbase content, SEO, share images        |
| `ui-blocks`            | `ui`      | Building or changing a creator block, settings, edit-in-place  |
| `kit-package`          | `kit`     | Kit helpers, theme, session cookie, forms, releasing kit       |
| `design-tokens`        | `design`  | Changing tokens, boards, logos and brand files                 |

## Working habits every skill assumes

- Read the skill before the code, and the repo's `docs/` before guessing.
- Before building something, search for one that exists (`grep -ri` the
  name and its synonyms). Asked for a new block or button, test sessions
  found the Quote block and the Copy link button were already there.
- Look at the real thing (the live page, the console, the deploy log)
  before saying how it is. Say when something is inferred.
- Finish the outcome, not the step: merged, released, checked live
  (`levuche-live-check`).
- Merging into `dev` and releasing to `main` are the owner's. Open the PR,
  get it green, give the link and say exactly what to tick
  (`levuche-release`).
