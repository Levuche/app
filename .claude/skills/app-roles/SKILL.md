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
  The owner's affiliate code on the live badge (`sites.badge_ref`) is set
  only for workspaces Buildbase says the person owns (`isOwner` in
  `src/lib/my-affiliate.ts`); a teammate's code never reaches a page.
  Something about the person, not the page (their own affiliate link on
  Home, Publish, Settings), is shown to every role and needs no permission.
  Where a role name must be compared (Buildbase's own admin rule, a
  viewer's note, admin's email), use `ROLE.admin`/`ROLE.editor`/`ROLE.viewer`
  from `permissions.ts`, never the word in quotes.
- The one list is `src/lib/permissions.ts`: each action (`ACTIONS`), the
  permission constants (`SITE_EDIT`, `SITE_PUBLISH`, `SITE_MANAGE`,
  `AUDIENCE_*`, Buildbase's `BILLING_*`, `SELLING_*`, `MEMBERS_*`), what
  Buildbase grants each role (`ROLE_GRANTS`), and the "who can" line for
  each action (`WHO_CAN`), and which roles someone may give
  (`rolesToGive`: admin only from the owner and admins, refused with
  `WHO_GIVES_ADMIN`). A new action gets its row there and in
  `docs/ROLES.md` together; `permissions.test.ts` fails if they differ.
- Check on the server every time. A server action on a page is wrapped,
  not hand-checked: `export const save = siteAction('edit', { workspace:
fromForm, refused: refusedAsMessage }, async ({ site }, previous, form) =>
…)` (`src/lib/sites.ts`, guard in `src/lib/site-action.ts`); the refusal
  is worded from `WHO_CAN`. A deleted page's action binds its own guard
  with `guardWith((id) => getSite(id, true))`. A guest's role is the
  owner's, so what waits for their email is asked apart, by the same guard
  (`emailFirst`, #1275). Screens read `getSite()`
  (`can`, `may`, `isOwner`, `ownerName`, cached once per request) and show a
  control through `<Allowed access action>` (`src/components/role-notice.tsx`),
  which renders the WHO_CAN line instead; a screen someone can only look at
  shows `<ReadOnlyNotice ownerName>`, naming the owner to ask, with
  `GuideLink team` beside it. `e2e/roles.spec.ts` runs every role on one
  page against the matrix (Settings, the editor's Publish button, Brand's
  read-only notice, the sale card's server refusal) and a role lowered
  just before a save: a change to what a role sees, or to a refusal,
  changes its `EXPECTED` too. Make a team page with `teamPage(page,
request, owner, { [session]: role })` and change a role with `setRole`
  (`e2e/live-page.ts`). Visit Brand before the other screens in a step:
  leaving it straight for another sign-in can leave the browser on it.
  `e2e/team-saves.spec.ts` covers two people saving the same part, and
  `live-actions.test.ts` an editor's agent publishing. A change to what a role can do is written up
  in `docs/help/team.md` (its table) as well as `docs/ROLES.md`. Reuse
  Buildbase's SDK screens and hooks (members, invitations, `usePermissions`,
  `WhenPermission`) before building one. Agent tools via
  `actorSite(actor, db, id, { allow: action })` or
  `openSite(ctx, id, action)` (`openDraft(ctx, id)` for `'edit'`), all one function in `src/lib/agent/tools.ts` on `siteAccess()` (`src/lib/ops/access.ts`). A hidden
  button is not a check.
- A refused page action also refreshes the screen (`guardWith(getSite, {
onRefused: refresh })`), so someone whose role was lowered mid-edit sees
  it read-only at once (#437). Saves that could overwrite a teammate's
  change name what they saw, go through `savePart(access, PART.x(), write)`
  and are refused naming who saved first (app-data, app-editor-dashboard
  skills). `getSite()` gives `userId` and `who(userId)` for that.
- Orders, buyers and money (`seeSales`, `sell`) are for the owner and
  admins: one rule in `holds` (`permissions.ts`), which `can`, `may` and
  `allows` all ask, so nothing checks it by hand (#438).
- Agent tools never give an agent more than its person's permissions.
- Money, buyers, emails and subscribers are hidden from roles without the
  view permission, with no hint of the numbers. Money gates use the named
  action (#438): `getSite().allows('buy' | 'receipts' | 'connectPayouts' |
'sell' | 'seeSales')` on screens, `siteAction(action, …)` on server
  actions, and the same `allows` check in API routes (the sale card answers
  403 `not_allowed` with `WHO_CAN.sell`). Never `can(BILLING_MANAGE)` by hand.
  Start selling (#187) follows them: the Seller terms and Stripe are the
  owner's (`connectPayouts`, others see "Ask the owner"), products and
  refunds `sell`, Settings > Selling `seeSales`.
- Notices go only to roles that may see what they're about (#443). A
  money or audience email reads its people with `noticeRecipients`
  (`src/lib/notice-recipients.ts`: owner, then admins, read when sent);
  never hand-filter Buildbase's members again. It skips a guest owner.
- Guests (#1108, Buildbase's `isAnonymous`) own their pages like anyone;
  they aren't a role. Read it only with `isGuest(user)` and show a person
  with `shownName`/`shownEmail` (`src/lib/guest.ts`), never `user.email`
  by hand: a guest's address is a placeholder that is never shown or
  emailed. A guest gets the banner and Save my page, never Sign out.
  What a guest may do is one list, `GUEST_RULES` in `guest.ts` (#1276): a
  row for each of permissions.ts's actions, null or what they're told, and
  `siteAction` asks it on every call. An action whose refusal can't say it
  gives `emailFirst` (Buy and Publish open the email step), one that keeps
  the page private despite its row gives `guest: 'may'`, and an API route
  asks `emailFirst(access, action)` itself. `guest-rules.test.ts` fails on
  a new server action or changing route until its answer for a guest is
  written there. On dev's own push it only warns (`src/test/undecided.ts`),
  as two pull requests can each pass and miss a row together; the next pull
  request, the release's too, fails until the row is there. In the browser BuyForm and /claim show the email and code
  step (`useGuestUpgrade`) first; anything else that waits (inviting,
  agents, the affiliate program) shows `GuestFirst` in place of the
  control; Buildbase's own screens are hidden from a guest by
  `GUEST_HIDDEN_SCREENS` (its server still takes an invitation sent
  straight to it). A guest whose email has an account moves the page
  instead (#1112): `startMove` (owner and guest only) writes a ticket,
  `/move` takes it once as a real account (`src/lib/move-ticket.ts`).
  Only an unpublished page that isn't a showcase moves. An idle guest's
  pages that never went live are freed by Buildbase's signed webhook
  (#1113, `src/lib/guest-cleanup.ts`); no person can ask for that.
  The whole flow is in docs/AUTH.md (Guests); the funnel in docs/FUNNEL.md.
- Add a test that a role without the permission is refused.

## Defaults

Owner fixed; invite form picks Editor; Buildbase default role viewer;
teams free, up to 10 people per page; no ownership handover.
