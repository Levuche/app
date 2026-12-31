# Claude Code notes for this repo

This repo is the Levuche creator app (app.levuche.com), the levuche.page Worker in `sites/` and the small Worker for uploaded pictures in `pictures/`. It is public: never commit secrets, tokens, client or
account ids, emails or anyone's personal data.

## Start here

1. Read the shared skills `levuche-skills`, then `levuche-map`. They live
   only in `Levuche/design`, and `.claude/shared-skills.mjs` copies them
   into this repo's `.claude/skills/` (git-ignored) at the start of every
   session, from `../design` when it's beside this repo or from a clone in
   `.claude/.design-cache` (design#100). So your Skill tool lists them
   with this repo's own. If it doesn't (a session started above the repos
   runs no hook), run `npm run skills` and read
   `.claude/skills/<name>/SKILL.md`. The copies are replaced on every run:
   change a shared skill only in `Levuche/design`.
2. Read README "Start here", then `docs/` (AGENTS, ANALYTICS, AUTH, BOTS, BRANCHES, COURSES, DATABASE, DEPLOY, ROLES, SELLING, SITES).
   What is planned for selling stands in `docs/selling-plan/` (README first).
3. Load the skills for the job (each one's description says when).
4. Before building any feature, load `app-roles` and plan its roles
   first (see "Roles first" below).

## The rule

Whenever you fix, decide or find out something another session could run
into, **update the matching skill in the same pull request** as the work,
and say so in the PR under What changes. This repo's skills live in
`.claude/skills/<name>/SKILL.md`. A shared skill lives only in
`Levuche/design`: change it there, in a PR into `main`, and link that PR
from this one (see `levuche-skills`).

## Roles first

Every feature, screen, server function, API route, agent tool or notice
must have its roles and permissions (RBAC) planned **before** any code:
which roles may do each new action or see each new kind of data, which
permission checks it, and what everyone else sees. Write the rows in the
issue and in `docs/ROLES.md` in the same pull request, check them on the
server, and fill "Roles and permissions" in the pull request; CI refuses
it empty. If the right row isn't clear, ask the owner before building.
Details: `app-roles`.

## A new section isn't done at the component

Before offering a new or changed section, component or setting from
`@levuche/ui`, read the shared skill `levuche-new-section` and do every
step it lists for this repo: the ui bump, `EDITOR_BLOCKS` or `LINK_BLOCKS`,
its name and line in creators' words, its drawing in `page-blocks.tsx`,
the section-menu and no-script tests, what AI agents are told, the help
guide in `docs/help/` and the check on a real page. Say in the pull
request which steps on levuche.com are left, with an issue for each.
Nobody should have to ask. Work for a module that isn't built yet
(selling, until #340 has the owner's go) stays pending.

## Every control can be named by looking

A button, link or tab whose words aren't all on screen (an icon, the folded
side menu, words that hide on phones) gets a tooltip from `Tip`
(`src/components/app-ui/tooltip.tsx`), never a `title` or a tooltip of
its own. The end-to-end accessibility check and ESLint fail without it.
Details: `app-editor-dashboard`.

## Tests with every change

Every pull request that changes code adds or changes a test for it, in the
same pull request: a unit test beside the code (`*.test.ts`), an end-to-end
spec in `e2e/` for a screen or a flow (desktop and phone, with the
accessibility and layout checks), and a read-only spec in `e2e/deployed/`
for anything that must still work after each deploy. A fix starts with a
test that fails before it. Money, sign-in, roles and deletes are tested for
success, bad input, a refused role, a dependency down and a duplicate
request. Never skip, loosen or delete a test to get green. Fill the "Tests"
part of the pull request with each check as PASS, FAIL or NOT RUN (with the
reason); CI refuses a code change with no test unless "No test needed:" is
ticked with a reason. Details: the shared skill `testing`, and for selling
`levuche-selling`.

## This repo's own skills

| Skill                  | Use it for                                                                        |
| ---------------------- | --------------------------------------------------------------------------------- |
| `app-editor-dashboard` | The overview (dashboard), page editor, publish screen and app layout              |
| `app-sites`            | levuche.page: request handling, visitor states, cache, CSP, creator page drawing  |
| `app-data`             | D1 tables and migrations, `siteStore`, picture uploads in R2, reports and pauses  |
| `app-agents`           | The MCP server for AI agents at /mcp: tokens, revoke, Actor and siteAccess, tools |
| `app-roles`            | Roles and permissions: the matrix, how to check, the pre-check for every feature  |

Shared skills (in `Levuche/design`, used by every repo): `levuche-skills`, `levuche-map`,
`levuche-brand`, `levuche-words`, `levuche-design-system`, `levuche-release`,
`levuche-new-section`,
`levuche-live-check`, `levuche-ui-review`, `levuche-design-sense`, `levuche-sign-in-billing`, `buildbase`, `cloudflare`,
`github`, `stripe-checkout`, `google-analytics`, `nextjs`, `testing`.

## Before you push

Branch `type/short-name` from `dev` (feature, fix, hotfix, chore, docs,
ci), run `npm run check`, `npm test`, `npm run e2e:build && npm run e2e`, open a PR into `dev` with the template filled. The
owner merges.

Every word people read is an everyday word: shops, teachers and creators
use Levuche, not programmers. Load the shared skill `levuche-words`, then run
`npm run skills` and `npm run words -- --base origin/dev`. CI runs the same
check and fails on a hard word in new or changed text until it's changed.

For anything people see, do the UI review in the shared skill
`levuche-ui-review` first: the layout check passes, and you have looked at
screenshots at 320, 390, 1024 and 1440 px in light and dark and put them in
the thread and the PR.
