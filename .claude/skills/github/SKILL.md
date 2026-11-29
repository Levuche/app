---
name: github
description: GitHub as the Levuche repos use it - branch naming, rulesets and required checks, the bypass box, squash vs merge commit, Actions workflows (ci, deploy, preview, storybook, release, dependency-review), Dependabot, CODEOWNERS, PR template, and what an agent can and can't do there. Use before opening, updating or merging a PR, editing a workflow, or reading a failed check.
---

# GitHub

> Shared skill. Canonical copy: `Levuche/design` `.claude/skills/github/`.
> Change it there too (see `levuche-skills`).

Official docs: `https://docs.github.com/en/actions` and
`https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets`.
The release flow itself is in `levuche-release`; this skill is the tool.

## The repos

All five are **public** under the `Levuche` org: anything in a commit, PR,
issue or comment is public. No secrets, ids, personal data or customer data.

| Repo      | Default | Flow                               | Workflows                               |
| --------- | ------- | ---------------------------------- | --------------------------------------- |
| `app`     | `dev`   | work branch → dev → main           | ci, deploy, preview, dependency-review  |
| `website` | `dev`   | work branch → dev → main           | ci, deploy, preview, dependency-review  |
| `ui`      | `dev`   | work branch → dev → main, then tag | ci, storybook, dependency-review        |
| `kit`     | `dev`   | work branch → dev → main, then tag | ci, release (on tag), dependency-review |
| `design`  | `main`  | work branch → main (no CI)         | none                                    |

## Branch names (the Branch rules check)

Into `dev` the head branch must match
`^(feature|fix|hotfix|chore|docs|ci|dependabot)/[a-z0-9._/-]+$`, for example
`fix/sign-in-overlay`. Into `main` only `dev` from the same repo is allowed.
A `claude/...` or other branch fails the required **Branch rules** check;
move the work to a `type/short-name` branch and open a new PR (close the
old one). Start from the current `dev`:
`git switch -c fix/short-name origin/dev`.

## Rulesets (app, website, ui, kit)

- `dev`: PR only, **1 approval**, approvals dismissed on push, **squash**
  merge, linear history, signed commits, required checks: Branch rules,
  Check and build (kit: Check and test), dependency-review, and End-to-end
  tests in the app (the website runs e2e but doesn't require it yet; ui
  also runs Storybook tests). Read the repo's `docs/BRANCHES.md` for the
  current list.
- `main`: PR only, 0 approvals, **merge commit** (never squash, so dev and
  main stay in step), same required checks.
- GitHub never lets the author approve their own PR. PRs opened by agents
  are authored by the account the agent pushes with, so the owner merges
  them as an org admin by ticking **"Merge without waiting for requirements
  to be met (bypass rules)"**. Tell them exactly that.
- An agent's own merge attempt is refused by the platform; don't retry or
  look for another route. The owner merges.
- Merging a release PR used to delete `dev` (auto-delete head branches).
  If `dev` is gone after a release, recreate it from `main`.

## Opening a PR

1. Fill the repo's `.github/pull_request_template.md`: **What changes**
   with Before/After, `Closes #n`, How to check it, the checklist.
2. Mention skill updates under What changes.
3. Subscribe to the PR's activity so CI results and reviews reach you; don't
   poll.
4. When a PR into `dev` is green, give the owner the link and say: tick the
   bypass box and merge (squash). For a release PR, say: merge with a merge
   commit and the bypass box.

## Reading failures

- Branch rules: the branch name (above).
- Check and build: `npm run check` (lint, Prettier, typecheck, unit tests in
  kit) then the build. Prettier also checks Markdown, including skills.
- End-to-end: Playwright on desktop and phone projects. Read the job log
  (the app uploads no report or trace artifacts); reproduce with
  `npm run e2e:build && npm run e2e` (see `testing`).
- dependency-review: a new dependency with a known vulnerability or a
  disallowed licence.
- A green PR can still break `dev` when two PRs merge together (app once
  had a duplicate import after #51 and #52). After merging a batch, check
  the dev deploy run.

## Dependabot

Weekly grouped updates into `dev`. The owner holds them during a launch;
some majors are ignored on purpose (eslint 10, TypeScript 7, Node 26 types
in website's `dependabot.yml`). Merge them after checking the preview.

## What an agent can use

- The GitHub MCP tools for PRs, files, branches, workflow runs and logs.
- `gh api -X GET search/...` for search, and `gh api` REST reads where the
  MCP tools fall short: open issues
  (`repos/Levuche/<repo>/issues?state=open&per_page=100`), `compare/main...dev`,
  `commits/<sha>/check-runs`, and run or job logs under `actions/`.
  GraphQL is blocked here, so `gh pr list` and `gh issue list` fail.
- Never force-push or rewrite someone else's branch; never skip or disable a
  test to get green; never push empty commits to retrigger CI.
- Settings (rulesets, environments, secrets, variables) are the owner's
  unless they ask; environments: `development` deploys only from `dev`,
  `production` only from `main`.

## When you learn something

Add it here in the same PR, under Pitfalls if it is a trap (see
`levuche-skills`).
