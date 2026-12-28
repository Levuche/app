# Sign-in

The app signs creators in with Buildbase. levuche.com and the app share one
session: signing in on either site signs you in on both, and signing out on
either ends it on both.

## How it works

1. A signed-out visitor opens any app page. `requireUser()` finds no valid
   session and calls Next.js's `unauthorized()`, so the visitor gets the
   sign-in screen (`src/app/unauthorized.tsx`) with a 401, at the same
   address. Nothing the page renders reaches them. Under Sign in, and under
   a guest's email step, a line says the person is 18 or over and links Levuche's Terms
   and Privacy policy (`AccountTermsNote`, #661), because signing in creates the account. The home page (`/`) is
   the one exception: a request without the session cookie is rewritten to
   `/sign-in` (`next.config.ts`), the same screen with a 200, so AI agents
   and readiness checkers can read it and its `Link` header
   ([AGENTS.md](AGENTS.md)). A cookie whose session has ended still gets
   the 401 there.
2. **Sign in** sends them to Buildbase's hosted page, which signs them in or
   creates their account.
3. Buildbase sends them back to the app with a one-time code. The browser
   posts it to `/api/auth/token`, which trades it for a session with the
   client secret and keeps the session in an httpOnly cookie.
4. The app goes on to the page they first asked for. The sign-in screen
   keeps that address in the tab as signing in starts
   (`src/lib/sign-in-return.ts`), because Buildbase brings everyone back to
   the front address, and a plain reload there cancelled its SDK's own way
   back. With nothing kept (signed in from another tab) it reloads.

Buildbase's SDK keeps an address of its own too: when the browser's ask
"who is signed in" (`getSession`, `/api/auth/session`) answers nobody **or
fails**, it keeps the page's address for ten minutes, and the next page
that finds a session goes there. A page left while it was still loading
had that ask cut off, so the page opened next was sent back to the one
just left (23 Dec 2026). `src/lib/read-session.ts` now asks again after a
pause when the ask fails: a page that is going away never reaches the
second ask, so it never says "signed out". Don't give the SDK a bare
`fetch` for `getSession`.

The cookie is named and set by `@levuche/kit` (`bb-session-id`, or
`bb-session-id-<environment>` for a development environment) with
`Domain=levuche.com`, so levuche.com, dev.levuche.com, app.levuche.com and
app-dev.levuche.com all read it. Every request checks the session with
Buildbase on the server (`getUser()`); the cookie alone is never trusted.
Who a session is is remembered in the Worker's memory for 30 seconds
(`src/lib/session-memo.ts`, keyed by a hash of the session id), so clicking
through the dashboard doesn't ask Buildbase on every request; signing out of
the app forgets it at once, and a session ended elsewhere can still be taken
for up to 30 seconds. The memo is kept on `globalThis`, because a route
handler and a page can load the module separately in one server, and a
sign-out also stops an answer already on its way from being kept (auth.spec,
"signing out ends the session on levuche.com too"). A guest is never remembered: they become an account the moment they give an email (#1111), and the checkout right after must see the account in whichever Worker answers. A role on a page is still asked every request
(`getSite`). A busy answer from Buildbase (429, 502, 503, 504) is asked once
more after a short wait (`src/lib/busy-retry.ts`). A read that gets no answer
is given up on after 8 seconds, not the SDK's 30 (`bb`), and the screen's
error page offers Try again. Anything that makes, buys or removes goes
through `bbWrites`, which keeps the 30 seconds, because a write given up on
may still have happened.

| Piece                                       | File                                                        |
| ------------------------------------------- | ----------------------------------------------------------- |
| Settings from the env                       | `src/lib/buildbase-config.ts`                               |
| Server client, `getUser()`, `requireUser()` | `src/lib/buildbase.ts`                                      |
| Code exchange, session, sign-out            | `src/app/api/auth/*/route.ts`                               |
| Cookie writing                              | `src/lib/session-cookie.ts`                                 |
| 20 tries a minute per address               | `src/lib/rate-limit.ts`, `AUTH_LIMITER` in `wrangler.jsonc` |
| 30 linked pages read a minute per creator   | `src/lib/rate-limit.ts`, `LINK_LIMITER` in `wrangler.jsonc` |
| Browser side, referrals                     | `src/components/buildbase-provider.tsx`                     |
| Sign-in button                              | `src/components/sign-in.tsx`                                |
| Account menu, sign-out                      | `src/components/account-menu.tsx`                           |

## Signing out

**Sign out** in the account menu calls the SDK's `signOut()`, which ends the
session at Buildbase from the browser (`POST /api/v1/public/logout`) and then
calls `/api/auth/signout`. That route ends the session at Buildbase again
(`endSession()` in `src/lib/buildbase.ts`), because the SDK clears the
browser's state even when its own call fails, and then clears the shared
cookie (`Domain=levuche.com`, `Max-Age=0`) and any old host-only one.

Either step alone signs the creator out of levuche.com: the cookie is gone
for every levuche.com host, and an ended session answers 401 wherever it is
still sent. levuche.com's own `/api/auth/signout` clears the same cookie,
but levuche.com has no Sign out button yet (signed in, its header shows
only Dashboard).

## Guests

A visitor from an ad can design a page before giving an email (#1108).
Nothing about the session changes: a guest is a Buildbase user with
`isAnonymous: true`, signed in through the same hosted page, code
exchange and cookie as anyone.

1. **Made.** "Make a page like this" on a permanent showcase opens
   `/new?showcase=<token>&quick=1`. Signed out, that is the sign-in
   screen in words of its own (`src/components/copy-sign-in.tsx`): **Start
   my page** goes straight on as a guest (`signIn(…, { method: 'guest' })`,
   with bot protection), and the visitor comes back signed in as a guest.
   **Sign in** beside it is the usual way, where Buildbase's page offers
   **Continue as guest** too.
   The quick copy is made at once with a generated free address
   (#1110, `src/lib/quick-copy.ts`), and a second visit opens the same copy.
   With `&made=1`, the page they made on levuche.com's home page waits in the
   tab while they sign in (docs/SITES.md).
2. **Shown.** Read a guest only with `isGuest(user)` from `getUser()`, and
   show a person with `shownName` and `shownEmail` (`src/lib/guest.ts`):
   a guest is "Guest", and Buildbase's placeholder address
   (`@anonymous.invalid`) is never shown or emailed. A guest sees a banner
   and **Save my page** in place of Sign out, since signing out would lose
   the guest for good (#1109). Save my page opens the email step of the page
   that's open, or of their newest page elsewhere (#1261,
   `src/lib/guest-save-href.ts`). Where something waits for an email (Team,
   Payment, AI agents, Affiliate program), `GuestFirst`
   (`src/components/guest-first.tsx`) says so in its place, and Buildbase's
   account window hides `GUEST_HIDDEN_SCREENS` (Members, Plan & Billing,
   credits, Connected agents) from a guest (#1262, #1263, #1274).
3. **Upgraded at Buy.** A guest can't reach a checkout: `checkBuy` refuses
   with `buyNeedsEmail`, and the Buy sheet (or Save my page) asks for an
   email and the 6-digit code Buildbase mails to it, with the SDK's
   `useGuestUpgrade()` (#1111, `src/lib/guest-upgrade.ts`). The code lasts
   10 minutes. Save my page asks for it even while the page still needs a
   fix, with no checkout after (#1260, `guest-save.tsx`). Once it's
   accepted the guest is an account with the same user id, so the page, its
   pictures and anything bought stay where they are, and the checkout opens
   with no second press.
4. **Moved when the email is taken.** Buildbase refuses an email that
   already has an account (`email_unavailable`). The sheet then offers
   **Sign in and keep this page**: the guest's session writes a one-time
   move ticket (30 minutes, its secret in the httpOnly `lv-move` cookie,
   only its SHA-256 in D1), signs out and opens sign-in, with the address
   they typed filled in (`signIn('/move', { loginHint })`, #1126). `/move`
   takes the ticket once as the real account and moves the page into a new
   workspace of theirs, address and all (#1112, `src/lib/move-ticket.ts`).
5. **Removed when idle.** Buildbase removes a guest who never gave an
   email after 30 idle days and sends `user.deleted` (`by: guest_expired`)
   and `workspace.deleted`. The billing webhook frees the guest's pages
   that never went live: sections, pictures, files and the address
   (#1113, `src/lib/guest-cleanup.ts`).

**Buildbase console**, development first, then production, by the owner:
the Guest sign-in method ticked on the app's client only; public sign-up
open to Anyone (the guest button hides otherwise); bot protection on;
idle guests removed after 30 days (Security > Account deletion); and the
webhook endpoint subscribed to `user.deleted` and `workspace.deleted`
([DEPLOY.md](DEPLOY.md)).

In the e2e stand-in, a session that starts `e2e-guest-` is a guest; code
`123456` is accepted, and `taken@example.com` already has an account
(`e2e/mock-buildbase.mjs`, `e2e/guest.spec.ts`).

## Writing a page or server function

Call `requireUser()` in every page, layout and server function that shows or
changes a creator's things, even under a layout that already calls it: a
layout and its page render side by side, so a check in the layout alone
doesn't stop the page. It's cached for the request, so the second call costs
nothing.

```tsx
export default async function Sites() {
  const user = await requireUser();
  // read only this creator's things, by user.id
}
```

Use `getUser()` only where a signed-out visitor is fine, and handle `null`.

## Settings

| Name                                 | Where                                                                                 | Value                                                         |
| ------------------------------------ | ------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| `NEXT_PUBLIC_BUILDBASE_ORG_ID`       | repository variable `BUILDBASE_ORG_ID`                                                | The org id from the Buildbase console                         |
| `NEXT_PUBLIC_BUILDBASE_ENVIRONMENT`  | repository variable `BUILDBASE_ENVIRONMENT`                                           | The development environment's key; production leaves it empty |
| `NEXT_PUBLIC_BUILDBASE_CLIENT_ID`    | repository variables `BUILDBASE_CLIENT_ID` (dev) and `BUILDBASE_PRODUCTION_CLIENT_ID` | The app's own sign-in client                                  |
| `NEXT_PUBLIC_BUILDBASE_REDIRECT_URL` | set in the workflows                                                                  | `https://app-dev.levuche.com` or `https://app.levuche.com`    |
| `NEXT_PUBLIC_AGENTS`                 | dev: set in the workflow; production: the `PRODUCTION_AGENTS` repository variable     | `on` shows AI agents ([AGENTS.md](AGENTS.md))                 |
| `BUILDBASE_CLIENT_SECRET`            | Worker secret                                                                         | The client's secret ([DEPLOY.md](DEPLOY.md#runtime-secrets))  |

The app's sign-in client is made in the Buildbase console by an owner, in the
same environment, with these redirect URLs:

- development: `https://app-dev.levuche.com` and `http://localhost:3000`
- production: `https://app.levuche.com`

With no settings, the app builds and runs, and every page says sign-in isn't
open on this address yet.

## Preview links and tests

A workers.dev preview link can't read the levuche.com cookie, so it always
shows the sign-in screen, and signing in there lands on app-dev.levuche.com.

The end-to-end tests sign in against a stand-in Buildbase server
(`e2e/mock-buildbase.mjs`, settings in `e2e/e2e.env`), never real accounts:

```sh
npm run e2e:build && npm run e2e
```

On a deployed preview (`E2E_BASE_URL=...`), the sign-in tests are skipped.

The stand-in also sells (#185): sellers, items, guest checkout and orders,
with test helpers to set a seller's state, put an item on sale, sell out or
change its price, switch selling off and hit the guest checkout limit
(`e2e/stand-in-selling.mjs` lists them).

## Not behind sign-in

`/preview` shows the creator page layout with sample content only. The
editor's own preview replaces it.

`/help` and `/help/<guide>` are the public help guides (from `docs/help/`).
They sit outside the `(app)` layout in `src/app/help/`, call neither
`requireUser()` nor `getUser()`, and show nothing of anyone's account.
`/report/<handle>` (reporting a page) and `/draft/<token>` (a private
preview link) need no session either.
