## What changes

**Before:**

**After:**

Closes #

## Roles and permissions

<!-- Required, CI checks it. See docs/ROLES.md. Tick one box. If you tick the
second, add a row for each new action or kind of data. -->

- [ ] Nothing changes for roles: no new action, screen, data, agent tool, notice or route
- [ ] Planned below, checked on the server, and `docs/ROLES.md` updated in this pull request

| Action or data | Owner | Admin | Editor | Viewer | Checked by | Others see |
| -------------- | :---: | :---: | :----: | :----: | ---------- | ---------- |

## Tests

<!-- Required, CI checks it. A pull request that changes code under src/,
sites/ or migrations/ must change a test (a *.test.ts beside the code, or a
spec in e2e/) or tick "No test needed:" with the reason. See the shared
skill `testing`. -->

- Tests added or changed:
- For a fix, the test that failed before the fix:
- [ ] No test needed: <!-- say why, e.g. only wording that no test reads -->

How each check went (PASS, FAIL or NOT RUN, with the reason for NOT RUN):

- `npm run check`:
- `npm test`:
- `npm run e2e`:

## How to check it

<!-- Steps a reviewer can follow, and a preview link if there is one. -->

## Checklist

- [ ] `npm run check` passes, and `npm run e2e` for anything people see
- [ ] No secrets, keys or personal data in the code, commits or screenshots
- [ ] Each role tried, or a test that a role without the permission is refused
- [ ] Docs and `.env.example` updated if setup changed
- [ ] Anything people see passes the UI review in `levuche-ui-review`: the layout check (`e2e/layout.spec.ts`) and screenshots at 320, 390, 1024 and 1440 px, light and dark, looked at and shown here
- [ ] Works with a keyboard and a screen reader, with readable contrast
- [ ] A new or changed section, component or setting has every step in `levuche-new-section` done for this repo, and what's left elsewhere is listed above with its issues
