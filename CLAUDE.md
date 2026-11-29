# Claude Code notes for this repo

This repo is the Levuche creator app (app.levuche.com) and the levuche.page Worker in `sites/`. It is public: never commit secrets, tokens, client or
account ids, emails or anyone's personal data.

## Start here

1. Read the skill `levuche-skills`, then `levuche-map`. If your Skill tool
   doesn't list them (a session started above the repo doesn't see them),
   read `.claude/skills/<name>/SKILL.md` in this repo directly.
2. Read README "Start here", then `docs/` (AUTH, BRANCHES, DATABASE, DEPLOY, SITES).
3. Load the skills for the job (each one's description says when).

## The rule

Whenever you fix, decide or find out something another session could run
into, **update the matching skill in the same pull request** as the work,
and say so in the PR under What changes. Skills live in
`.claude/skills/<name>/SKILL.md`. Shared skills are copies; their canonical copy is in `Levuche/design`.
If you change one here, make the same change there (see `levuche-skills`).

## This repo's own skills

| Skill                  | Use it for                                                                       |
| ---------------------- | -------------------------------------------------------------------------------- |
| `app-editor-dashboard` | The overview (dashboard), page editor, publish screen and app layout             |
| `app-sites`            | levuche.page: request handling, visitor states, cache, CSP, creator page drawing |
| `app-data`             | D1 tables and migrations, `siteStore`, picture uploads in R2, reports and pauses |

Shared skills (same in every Levuche repo, listed in
`.claude/skills/shared.txt`): `levuche-skills`, `levuche-map`,
`levuche-brand`, `levuche-design-system`, `levuche-release`,
`levuche-live-check`, `levuche-sign-in-billing`, `buildbase`, `cloudflare`,
`github`, `stripe-checkout`, `google-analytics`, `nextjs`, `testing`.

## Before you push

Branch `type/short-name` from `dev` (feature, fix, hotfix, chore, docs,
ci), run `npm run check`, `npm test`, `npm run e2e:build && npm run e2e`, open a PR into `dev` with the template filled. The
owner merges.
