---
name: buildbase
description: Buildbase (@buildbase/sdk and the Buildbase console) as Levuche uses it - sign-in clients, dev vs production environments, workspaces, the add-on and entitlements, content, forms, analytics, Tracking & tags, API tokens and error codes. Use before touching sign-in, billing, content, forms or tags in app or website, or before any Buildbase console step.
---

# Buildbase

> Shared skill. Canonical copy: `Levuche/design` `.claude/skills/buildbase/`.
> Change it there too (see `levuche-skills`).

Levuche is its own product; Buildbase is a third-party service it uses for
sign-in, workspaces, billing (Stripe), content, forms, email and analytics.
Screens that "open Buildbase" (hosted sign-in, account settings, billing
dialogs) are Buildbase's and are not redesigned by us.

## Official docs: read them, don't guess

- With the Buildbase connector: `search_docs` (also finds HTTP API
  operations), `fetch_doc` for a whole page, `get_api_operation` for one
  endpoint's exact contract. Docs live at `https://docs.buildbase.app`.
- Pages worth knowing: `/sign-in-setup/overview`, `/quick-start/production`,
  `/quick-start/environments-console`, `/billing/add-ons`,
  `/billing/entitlements`, `/tracking/overview`, `/tracking/consent`,
  `/reference/error-codes`, `/webhooks/overview`.
- The connector acts as the person who connected it. Before any console
  change say which organization and environment ("production" or the
  dev environment). Deleting, sending to an audience, members, roles,
  webhooks and money go through the destructive tool and need the owner's
  yes.

## How Levuche is set up

- One Buildbase organization with two environments: **development**
  (app-dev.levuche.com, dev.levuche.com, previews, localhost) and
  **production** (levuche.com, app.levuche.com). Each has its own users,
  sign-in clients, content, forms, catalog and senders. Set things up in
  development first, check them, then repeat in production.
- An environment is selected in code by `NEXT_PUBLIC_BUILDBASE_ENVIRONMENT`
  (the dev environment's key). **Empty means production.**
- Two sign-in clients per environment: one for the website (redirect
  `https://levuche.com` / dev) and one for the app (redirect
  `https://app.levuche.com`, `https://app-dev.levuche.com`,
  `http://localhost:3000`). Both use **email code** sign-in.
- One session cookie shared by levuche.com and the app (see
  `levuche-sign-in-billing`).
- Each Levuche page (creator site) is a **workspace**. The **$9 add-on**
  (slug `levuche`, lifetime, bought by a workspace) grants the feature
  `site`. A site may go live only when its workspace holds `site`.
- Content (blogs, docs, FAQs, testimonials, collections, the `legal`
  docs folder) drives levuche.com copy. Slugs are the contract: see
  `website/docs/BUILDBASE.md`.
- Tags (GA4, GTM) are attached to sign-in clients in Tracking & tags, never
  hard-coded (see `google-analytics`).

## Where settings live

| Setting                        | Lives in                                                        | Secret? |
| ------------------------------ | --------------------------------------------------------------- | ------- |
| Org id                         | GitHub variable `BUILDBASE_ORG_ID` → `NEXT_PUBLIC_…`            | No      |
| Environment key                | GitHub variable `BUILDBASE_ENVIRONMENT` (dev only)              | No      |
| Client id                      | GitHub variables (dev, and a production one per repo)           | No      |
| Client secret                  | Worker secret `BUILDBASE_CLIENT_SECRET` (`wrangler secret put`) | Yes     |
| API token (`<orgId>:<secret>`) | Worker secret `BUILDBASE_API_TOKEN` (website content)           | Yes     |
| Webhook / form ids             | Worker secret or var, see each repo's `docs/`                   | Varies  |

Never put a secret in `wrangler.jsonc`, `.env.example`, a commit, an issue
or a chat. The repos are public.

## Console-only steps (a person must do them)

The connector and API can't do these; hand them to the owner with the exact
menu path:

- Seeing or regenerating a **client secret** (shown once) and pasting it as
  a Worker secret. Regenerate it if it was ever on screen while an agent
  worked.
- Sign-in client settings: redirect URLs, methods ticked on the client,
  **Tracking & tags** attached to a client (User management > Access >
  Authentication > Settings > Edit on the client).
- The billing catalog (add-ons, plans, prices) in production.
- Email **sender** for the environment (Messaging > Sender accounts). With
  no default sender, sign-in codes are not sent ("Email sign-in is
  unavailable for this organization").
- API keys with an owner role: review and deactivate unused ones.

## Pitfalls we have hit

- **Redirect URLs match letter for letter**, trailing slash included. A
  missing one fails with "Invalid redirect URL".
- **A method does nothing until it is ticked on the client**, and the
  Branding preview is a sample card: check with "Open the live page" or
  Test.
- **The SDK's full-screen sign-in overlay** ("Redirecting...", "Signing you
  in...") showed mid-screen on both sites; we turn it off and let the page
  load itself after sign-in (website#88, app#60). Keep it off.
- **After sign-in the page must refresh its own state**; the app once stayed
  on "Sign in" until a manual reload (fixed in app#60).
- **Plan-group 404s are expected**: Billing and receipts asks for
  `subscription/plan-group/versions`, production sells only an add-on, and
  SDK 1.x reads 404 as "no plans" (`NO_PLANS_AVAILABLE`). Not a bug.
- **"Buildbase did not start the checkout"** hides the reason. Log
  `err.status`, `err.code` and `err.message` (app#65 does) and read Stripe's
  request log; it was Stripe Managed Payments (see `stripe-checkout`).
- **Entitlement checks fail open** for slugs a plan version doesn't
  mention, unless `strictAbsent` is set. Gate on the slug (`site`), not on a
  plan name.
- **Contact form captcha**: turn on "Require a captcha" only after the code
  that solves the Built-in check is deployed in that environment, or every
  message is refused.
- **Content needs a published version**: collections can't be read until
  one is published; unpublished legal docs show "still being written".
- **Analytics domains**: track `levuche.com` and `app.levuche.com` in
  production (dev hosts in development) and turn on "Only listed domains".
- Moving catalog/config between environments: Environments > Changes or
  `npx @buildbase/sdk env diff` / `env push`; check add-ons by hand.
- **Ending a session**: the SDK's `signOut()` posts to
  `/api/v1/public/logout` with the session in `x-session-id`, then clears
  local state even if that call failed. A server route that must end the
  session itself calls the same endpoint; read the operation's contract with
  the docs tools rather than guess an SDK method.
- Assets (`/api/assets`, end-user uploads) take images only: anything
  else is refused at upload. Video for the website has to come from
  another host. Nothing in our repos records the host Buildbase serves
  content images from; read it from a real asset URL, don't guess it.

## When you learn something

Add it under Pitfalls (symptom, cause, fix) in this file, in your PR.
