---
name: app-roles
description: Roles and permissions (RBAC) for Levuche pages - owner, admin, editor, viewer, later shop helper - the permission matrix in docs/ROLES.md, how code checks can(permission) and isOwner, and the pre-check every feature must pass. Load before planning, building or reviewing ANY feature, screen, server function, API route, agent tool or notice, and before filling a pull request.
---

# Roles and permissions (RBAC)

Doc: `docs/ROLES.md` (the matrix, the one source of truth). Tracker: #431.

## The pre-check (do this before writing code)

A feature is not ready to build until its roles are planned. Before any
code, for every new action, screen, kind of data, agent tool, notice or
API route:

1. List what the feature lets someone do and what data it shows.
2. Give each one a row: which roles may, checked by which permission
   (`app:site:edit`, `app:site:publish`, `app:site:manage`,
   `workspace:billing:*`, `workspace:selling:*`, `app:audience:*`,
   `workspace:members:*`) or `isOwner`. Reuse before adding a new one.
3. Say what a role that may not sees: read-only with "Only admins can…",
   or nothing at all for money, buyers, emails and subscribers.
4. Put the rows in the issue ("Who can do this") and in `docs/ROLES.md`
   in the same pull request. If the issue has none, add them to the issue
   first and tell the person.
5. If a row isn't obvious from the matrix (new kind of data, money,
   other people's personal data), stop and ask the owner before building.

Then build it with the checks below, and fill "Roles and permissions" in
the pull request. CI (`.github/workflows/pr-roles.yml`) fails a pull
request that leaves it empty.

## Rules for the code

- Check permissions, never role names. Only the owner is checked by
  `isOwner` (admins hold every permission, so delete and Stripe connect
  can't be a permission).
- The one list is `src/lib/permissions.ts`: each action (`ACTIONS`), the
  permission constants (`SITE_EDIT`, `SITE_PUBLISH`, `SITE_MANAGE`,
  `AUDIENCE_*`, Buildbase's `BILLING_*`, `SELLING_*`, `MEMBERS_*`), what
  Buildbase grants each role (`ROLE_GRANTS`), and the "who can" line for
  each action (`WHO_CAN`). A new action gets its row there and in
  `docs/ROLES.md` together; `permissions.test.ts` fails if they differ.
- Check on the server every time: server functions via `getSite()`
  (`src/lib/sites.ts`: `can`, `may`, `isOwner`), agent tools via
  `actorSite(actor, db, id, { allow: action })` or
  `openSite(ctx, id, action)`, both on `siteAccess()` (`src/lib/ops/access.ts`). A hidden
  button is not a check.
- Agent tools never give an agent more than its person's permissions.
- Money, buyers, emails and subscribers are hidden from roles without the
  view permission, with no hint of the numbers.
- Notices go only to roles that may see what they're about (#443).
- Add a test that a role without the permission is refused.

## Defaults

Owner fixed; invite form picks Editor; Buildbase default role viewer;
teams free, up to 10 people per page; no ownership handover.
