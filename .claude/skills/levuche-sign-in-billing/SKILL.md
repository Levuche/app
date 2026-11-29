---
name: levuche-sign-in-billing
description: How sign-in works across levuche.com and app.levuche.com (one Buildbase session, the shared bb-session-id cookie from @levuche/kit/server, requireUser, unauthorized, the token exchange, rate limits) and how a creator buys the $9 add-on that lets a site go live (the site feature, finding the offer, the buy action, refusals, receipts, the website's Buy button). Use before changing any auth route, cookie, provider option, permission check, Publish/buy flow or pricing display.
---

# Sign-in and billing

> Shared skill. Canonical copy: `Levuche/design`
> `.claude/skills/levuche-sign-in-billing/`. Change it there too (see
> `levuche-skills`). Provider details: `buildbase`, `stripe-checkout`.
> Full docs: `app/docs/AUTH.md`, `app/docs/SITES.md`,
> `website/docs/BUILDBASE.md`.

## Sign-in flow (both sites)

1. Signed-out visitor hits a protected app page → `requireUser()` finds no
   valid session → Next `unauthorized()` → `src/app/unauthorized.tsx`
   (401, same URL; needs `experimental.authInterrupts`).
2. Sign in → `auth.signIn(returnPath)` → Buildbase's hosted page (email
   code). Full-page redirect, so no CSP entry needed.
3. Back with a one-time code → SDK `handleAuthentication` → `POST
/api/auth/token` → `exchangeCode({ code, clientId, clientSecret })` →
   httpOnly cookie. That route is the **only** file that reads the client
   secret.
4. Page does a full `window.location.reload()` (guarded to once per 10 s)
   because `router.refresh()` doesn't leave the `unauthorized()` boundary.

Website: header shows "Sign in" + "Get started" (a real link to
`/dashboard` that also calls `signIn`), or "Dashboard" when signed in.
`/dashboard` 307s to the app, carrying `?ref=`.

## Sign-out (both sites)

1. App account menu → SDK `signOut()`: revokes the session at Buildbase
   from the browser (`POST /api/v1/public/logout`, `x-session-id`), then
   calls `onSignOut` → `POST /api/auth/signout`. The SDK clears local state
   **even when its revoke fails**.
2. App `/api/auth/signout` only clears the cookie, with
   `Domain=levuche.com` + `Max-Age=0` and the old host-only one. It doesn't
   end the session at Buildbase itself, so if the browser's revoke fails the
   session stays valid (up to 30 days) in any copy of the cookie (app#15).
3. levuche.com reads no cookie (or a 401 from Buildbase if a copy remains)
   and shows signed out on its next load. An open tab updates only on reload.
4. levuche.com has the same `/api/auth/signout` (cookie only, no server
   revoke) but **no Sign out control**: signed in, its header shows only
   "Dashboard". Signing out "on levuche.com" needs a button there first.
5. Tests: app `e2e/auth.spec.ts` (cookie cleared, session ended); the
   stand-in's `.../logout` ends any `e2e-` session but
   the shared `e2e-session`. Localhost cookies have no `Domain`, so the
   `Domain=levuche.com` part is only provable on app-dev / dev.levuche.com
   (`levuche-live-check`).

## The shared cookie (don't break it)

- Name, domain and options come from `@levuche/kit/server`:
  `sessionCookieName(env)` → `bb-session-id` in production,
  `bb-session-id-<env key>` in development; `Domain=levuche.com` on
  levuche.com hosts, host-only elsewhere (localhost, workers.dev);
  `sessionCookieOptions(url)`; and append `expireHostOnlySessionCookie()`
  after `cookies.set()` to clear the old host-only cookie.
- Any app that names or scopes the cookie itself silently breaks sign-in
  across sites. Both sites must use the same Buildbase org and environment.
- levuche.page never gets the cookie.
- workers.dev previews can't read it, so previews always look signed out.
- The cookie is never trusted alone: `getUser()` asks Buildbase every
  request (React `cache`, once per request); 401/403/404 → `null`, any
  other error throws.

## Rules in code

- Call `requireUser()` (or `getSite()`) in **every** page, layout and server
  function that shows or changes a creator's things. A layout and its page
  render side by side; a layout's check doesn't protect the page.
- Every server action that changes a site re-checks `can(SITE_EDIT)`
  (`app:site:edit`). `getSite()` turns non-members, 403 and 404 into
  `notFound()` so ids can't be probed.
- Auth POST routes start with `refuseCrossSiteAuthPost(request)` then the
  rate limit (`AUTH_LIMITER`, 20/min per IP+route, 429 with Retry-After).
  `GET /api/auth/session` is **not** rate-limited (runs on every load).
- Provider options: `fullScreenLoader={false}` (the overlay hung, website#88,
  app#60); app trims Buildbase UI (no workspace create button, no danger
  zone, no auto plan dialog); `handleEvent` refreshes on events except
  `workspace:changed`.
- Import `@buildbase/sdk/css` **before** `globals.css`; the website styles
  `.saas-os-ui` with Levuche colours (keep light and dark in step).
- The SDK logs a refused sign-in only in development builds; show the
  message yourself (website#7).
- Without Buildbase values (`isAuthConfigured` false) every feature turns
  off cleanly: the app says "Sign-in isn't open on this address yet", the
  website hides sign-in. CI builds with no secrets.

## Sites, roles, limits

A site is a Buildbase workspace. Roles in the dev environment: admin,
editor (`app:site:edit`), viewer (default). Billing: `workspace:billing:manage`
to buy, `workspace:billing:view` for receipts. Five sites per account; new
accounts start with none.

## Buying the add-on (app Publish page)

- A site goes live only when its workspace has feature `site`:
  `workspace.entitlement?.features?.['site'] === true` (anything else is no).
- Find the offer by what it grants (`siteOffer(offers)`: item
  `{ itemSlug: 'site', itemKind: 'feature' }`, prefer `purchasable`); never
  hard-code slug, name or price. They live in Buildbase Billing > Add-ons.
- `buySite` action: `bb.addOns.purchase(workspaceId, { offerSlug, currency,
successUrl, cancelUrl, metadata })`. `checkout` → redirect to Stripe;
  `payment_required` → hosted invoice; return to
  `/sites/<id>/publish?done=paid|not-paid`.
- On refusal, log status, code, reason and message as JSON
  (`Buildbase did not start the checkout`) and put only a safe tag in the
  URL (`?done=not-bought&why=<CODE>`); `whyNoCheckout` turns known codes
  into plain words.
- Publish, rollback and "Put back online" all check `paid` on the server.
- Receipts: "Billing and receipts" opens Buildbase's subscription screen.
- A refund or dispute doesn't take a site down yet (needs billing webhooks).

## Prices on levuche.com

- From Buildbase's public billing API (`src/lib/billing.ts`), never from
  copy: add-ons first, then plans in group `levuche`; revalidate 300 s;
  sample `content/buildbase/billing.json` without an org.
- Buy button (`buy-add-on.tsx`): `usePurchaseAddOn` → Stripe Checkout;
  asks "For which page?" when signed in with several workspaces; signed out
  → sign in to `/pricing?buy=<slug>` then resumes once.

## Pitfalls

- Production has its own client (`BUILDBASE_PRODUCTION_CLIENT_ID`) and an
  empty environment key; deploy workflows hard-code that so dev can't reach
  production.
- The e2e stand-in Buildbase must answer auth routes and `permissions/me`
  in the `{ success, data }` wrapper and the org settings, or the SDK's
  button and switcher hang.
- Before website#65 (2026-11-26) levuche.com set a **host-only**
  `bb-session-id` (30 days). The app can't clear another host's host-only
  cookie, so for someone holding one, app sign-out leaves levuche.com
  signed in with that older session until it lapses or they sign in again
  there (the website's sign-in expires it).
- Referral codes live in each site's local storage; links into the app must
  carry `?ref=` (kit `withReferral`, `forwardReferral`).

## When you learn something

Add it here in the same PR (see `levuche-skills`).
