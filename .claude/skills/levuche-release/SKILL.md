---
name: levuche-release
description: How a Levuche change goes from a work branch to production - branch, PR into dev, preview link, squash merge, dev deploy, release PR dev to main with a merge commit, production deploy, tagging ui and kit releases, bumping consumers, what to hand the owner, and the order across repos. Use before opening a release PR, cutting a ui or kit version, bumping a package in app or website, or planning a launch.
---

# Levuche release and deploy

> Shared skill. Canonical copy: `Levuche/design` `.claude/skills/levuche-release/`.
> Change it there too (see `levuche-skills`). GitHub mechanics (rulesets,
> checks, bypass) are in `github`.

## One change

1. Issue first, with a milestone, a priority (`P0: before launch`,
   `P1: soon after`, `P2: later`) and an area label.
2. Branch from current `dev`: `git switch -c fix/short-name origin/dev`
   (types feature, fix, hotfix, chore, docs, ci; lower case). One issue, one
   branch, one PR. Don't stack branches: squashes repeat every earlier
   message.
3. PR into `dev` with the template filled: Before/After, `Closes #N`, how to
   check it, checklist. `Closes` works only in a PR into the default branch
   (`dev`): in a `dev` → `main` release PR it closes nothing (app#44 and
   web#80 stayed open), so close shipped issues by hand after a release. A
   PR that does part of an issue says `Part of #N`; move the rest of that
   issue to the next milestone yourself, with a comment on what shipped. Title is a plain sentence of what changes for the
   person ("Draw the overview's phone preview at a phone's width"); it
   becomes the squash commit.
4. CI and the preview: app and website upload a preview version
   `pr-<n>` of the dev Worker and comment the link. Previews can't show
   signed-in screens (cookie is on levuche.com); check those on the dev site
   after merge.
5. Merge: **squash** into `dev`. The push deploys the dev Worker
   (app-dev / dev.levuche.com / sites-dev) and, in the app, applies D1
   migrations to the dev database first.
6. Check it live on dev (`levuche-live-check`).

## A release of app or website (dev → main)

1. Make sure `dev` is green and checked on the dev site, signed in, phone and
   desktop, light and dark.
2. PR from `dev` into `main`. App title `Release: <plain summary>`; body
   lists the PRs released and says "Merge with a merge commit; that runs
   the production deploy."
3. **Merge commit**, never squash, so dev and main stay in step.
4. The push to `main` deploys production (and applies migrations to the
   production D1). Watch the Deploy to Cloudflare run, then check the live
   site.
5. If `dev` was deleted by the merge (auto-delete head branch), recreate it
   from `main`.
6. Redeploy without a change: Actions > Deploy to Cloudflare > Run workflow
   on the branch. Prefer that over `npm run cf:deploy` by hand, which reads
   your `.env.local`.

Before a release, check things that only bite in production:

- CSP is enforced only on the production host; dev and previews are
  report-only. Read the dev console and `csp-violation` logs; add hosts.
- Production uses its own Buildbase client and an empty environment key.
- Buildbase production must have the same setup as development (clients,
  redirect URLs, add-on, content, forms); `npx @buildbase/sdk env diff`.
- Worker secrets exist on the production Worker.

## A release of ui or kit (packages)

1. Every PR adds a CHANGELOG line under `## Unreleased` (ui groups:
   Added, Changed, Fixed, **An app must change**).
2. Release PR into `dev` from `chore/release-x.y.z`: bump `version` in
   `package.json` **and** `package-lock.json` (its top and `packages[""]`),
   turn Unreleased into `## x.y.z (YYYY-MM-DD)` (ui) or `## x.y.z` (kit; its
   release workflow matches exactly) with a one-line summary and "An app
   must change" (write "Nothing is required" rather than drop it), and point
   every install line at the new tag: `git grep -n 'ui#v'` (ui has two,
   README and `stories/docs/GettingStarted.mdx`). Sweep the README for
   stale "work in flight" notes. Titles: ui "Prepare the x.y.z release",
   kit "Release x.y.z". ui#102 is a model.
3. PR `dev` → `main`, merge commit.
4. Tag the merge commit on `main`:
   `git switch main && git pull && git tag -a vX.Y.Z -m "@levuche/<package> X.Y.Z" && git push origin vX.Y.Z`.
   Kit's `docs/RELEASING.md` uses this annotated form; ui's README and
   every tag so far (ui v0.1.0 to v0.5.0, kit v0.1.0, v0.2.0) are plain
   `git tag vX.Y.Z`. Installs work the same; don't redo old tags.
   Pushing tags is the owner's (or an agent the owner asked). Kit's release
   workflow then publishes the GitHub release and checks the tag equals
   `package.json` and sits on `main`.
5. Tags are never moved or deleted once used; fix with a new patch.
6. Bump each consumer in its own PR (`chore/ui-x.y.z`, title "Use
   @levuche/ui x.y.z"): `npm install github:Levuche/ui#vX.Y.Z`, read the
   release's "An app must change", apply it, run that app's tests. Two
   lines move in `package.json` and three in `package-lock.json`: the
   `packages[""]` dependency spec, and under `node_modules/@levuche/ui` its
   `version` and `resolved` (`git+ssh://git@github.com/Levuche/ui.git#<sha>`).
   Prove the sha is the tag's commit:
   `git ls-remote https://github.com/Levuche/ui 'refs/tags/vX.Y.Z*' refs/heads/dev`
   prints the tag's sha (the `^{}` line, for an annotated tag); `resolved`
   must equal it, not the dev line, and `git grep -n 'ui#dev'` finds
   nothing.

Console work (Buildbase, Stripe, Cloudflare) leaves nothing in the repos.
After a console step, tick its box on the plan issue and comment on its
issue in plain words; never copy client or account ids, secrets or emails
into an issue or a skill. Before reporting a release's status, check the
issues against the merged PRs: the plan issues' boxes lag (app#45, web#83).

## Order across repos

ui/kit change merged → package release and tag → app/website bump PR into
dev → app/website release. Never release an app that pins a package to
`#dev`: app#74 did, and app#77 (2026-11-29) shipped ui from a dev commit to
production. ui 0.6.0 (EditMode, BlockFrame) carries that code; the app moves
to `#v0.6.0` in its own PR before its next release.

## Who approves

README and CONTRIBUTING say someone other than the author approves. In
practice the owner merges with the bypass box (`github`). Agents never
approve or merge.

## What to tell the owner

Give the link and the exact action: "Tick 'Merge without waiting for
requirements to be met (bypass rules)', then Squash and merge" for a PR into
dev; "…then Create a merge commit" for a release PR. Then say what to check
afterwards.

## Pitfalls

- A green PR can still break `dev` when two merge together; check the dev
  deploy after a batch.
- Previews share the dev D1: a PR's new migration reaches it only after
  merge, so a preview needing a new column can fail until then.
- The first merge into dev creates the dev Worker; before that, previews
  skip with a warning.
- Don't connect Cloudflare Workers Builds as well: every push deploys twice.

## When you learn something

Add any release trap here in the same PR (see `levuche-skills`).
