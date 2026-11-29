---
name: cloudflare
description: Cloudflare as Levuche uses it - Workers built with OpenNext, wrangler.jsonc environments, D1 migrations, R2 buckets, Worker secrets, custom domains vs routes (the *.levuche.page wildcard), API token permissions, Access for dev sites, observability logs and the CSP report log. Use before changing wrangler config, deploy workflows, DNS, domains, secrets or when a deploy or route fails.
---

# Cloudflare

> Shared skill. Canonical copy: `Levuche/design` `.claude/skills/cloudflare/`.
> Change it there too (see `levuche-skills`).

## Official docs

- Search with the Cloudflare docs tool (`search_cloudflare_documentation`)
  or read `https://developers.cloudflare.com/workers/`.
- Key pages: Workers routing (`/workers/configuration/routing/routes/` and
  `/custom-domains/`), Wrangler configuration (`/workers/wrangler/configuration/`),
  D1 migrations (`/d1/reference/migrations/`), R2 (`/r2/`), secrets
  (`/workers/configuration/secrets/`), OpenNext
  (`https://opennext.js.org/cloudflare`).
- The Cloudflare connector in our sessions may be signed in to a
  **different account** than the one that holds levuche.com. Check the
  account before trusting what it lists; don't change anything through it
  unless it is the Levuche account.

## What runs where

| Worker              | Repo / config              | Address                                     | Deployed from |
| ------------------- | -------------------------- | ------------------------------------------- | ------------- |
| `levuche-com`       | website `wrangler.jsonc`   | `levuche.com` (www 301s to it)              | `main`        |
| `levuche-com-dev`   | website, `env.dev`         | `dev.levuche.com`                           | `dev`         |
| `levuche-app`       | app `wrangler.jsonc`       | `app.levuche.com`                           | `main`        |
| `levuche-app-dev`   | app, `env.dev`             | `app-dev.levuche.com`                       | `dev`         |
| `levuche-sites`     | app `sites/wrangler.jsonc` | routes `*.levuche.page/*`, `levuche.page/*` | `main`        |
| `levuche-sites-dev` | app `sites/`, `env.dev`    | `sites-dev.levuche.com/<handle>`            | `dev`         |
| `levuche-storybook` | ui `wrangler.jsonc`        | `storybook.levuche.com` (public)            | `dev`         |

Bindings in the app: D1 `DB` (`levuche-app`, `levuche-app-dev`), R2 `FILES`
(`levuche-files`, `levuche-files-dev`), rate limiter `AUTH_LIMITER`.
`keep_vars: true` keeps dashboard vars across deploys. Pull-request previews
are versions of the dev Worker with the alias `pr-<n>`, posted on the PR.

Deploys run only from GitHub Actions (`deploy.yml`, `preview.yml`). Never
also connect a repo to Cloudflare's Workers Builds, or every push deploys
twice.

## Custom domains vs routes (the levuche.page lesson)

- **Custom domain** (`"custom_domain": true`): the Worker is the origin;
  Cloudflare makes the DNS record and certificate. No wildcards. Used for
  levuche.com, app., app-dev., dev., sites-dev.
- **Route** (`"pattern": "*.levuche.page/*", "zone_name": "levuche.page"`):
  needed for a wildcard. A route needs a **proxied DNS record** or the name
  doesn't resolve. For levuche.page that is `*` AAAA `100::` (every handle)
  and `@` AAAA `100::` (the bare domain, which shows the Levuche intro).
  Both proxied. Universal SSL covers the domain and one level of
  subdomains, which is all handles need.
- Adding DNS records and editing tokens are the owner's (dashboard).

## The deploy API token

The repo secret `CLOUDFLARE_API_TOKEN` (and variable
`CLOUDFLARE_ACCOUNT_ID`) deploy everything. It needs:

- Account: Workers Scripts Edit, **D1 Edit** (deploy applies migrations),
  Account Settings Read, Workers R2 Storage Edit if a deploy should make
  buckets.
- Zone `levuche.com`: Workers Routes Edit, DNS Edit, Zone Read.
- Zone `levuche.page`: **Workers Routes Edit and Zone Read**.

"No access to the specified resource" on the levuche.page routes call
meant the token lacked that zone. When the owner says they updated the
secret and it still fails, check the token list: the pasted value may be an
older token. Editing a token's permissions keeps its value, so GitHub
needs no change.

## Secrets and vars

- Runtime secrets go on the Worker: `npx wrangler secret put NAME` (add
  `--env dev` for the dev Worker). Never in `wrangler.jsonc` or the repo.
- App secrets: `BUILDBASE_CLIENT_SECRET`, `STAFF_USER_IDS`. Website:
  `BUILDBASE_CLIENT_SECRET`, `BUILDBASE_API_TOKEN`,
  `BUILDBASE_CONTACT_FORM_ID`, optional `BUILDBASE_WEBHOOK_SECRET`.
- A Worker that doesn't exist yet can't hold secrets: the first deploy
  creates it, then the owner adds its secrets (they take effect at once).
  A placeholder Worker (workers.dev and previews off, no domain) can be
  made earlier; the deploy replaces its code and keeps its secrets.

## D1

- Migrations in `migrations/NNNN_name.sql`, applied by the deploy before
  the Worker goes out (`npx wrangler d1 migrations apply DB --remote`, plus `--env dev` on dev). See
  `app/docs/DATABASE.md`.
- Add a new numbered file; never edit one that has shipped. Two PRs adding
  the same number conflict: renumber before merge.
- The sites Worker reads the same D1 as the app.

## R2

Turning on R2 needs a card on the Cloudflare account (owner only; the
checkout shows $0 due but still asks for card details, so an agent
stops there). Buckets are private; a deploy fails until its bucket exists.

## Access (team-only dev sites)

dev.levuche.com, app-dev.levuche.com and preview links belong behind
Cloudflare Access (Zero Trust > Access > Applications). Tests see past it
with the service-token secrets `CF_ACCESS_CLIENT_ID` and
`CF_ACCESS_CLIENT_SECRET`; without them the smoke test only confirms Access
asks for sign-in. A workers.dev preview can't read the levuche.com session
cookie, so it always shows sign-in.

## Logs

Workers > the Worker > Observability. The app writes `csp-violation` lines
from `/api/csp-report`, and logs Buildbase refusals. Logs keep the message
you log: log status and code, not only the stack.

## Pitfalls

- Cloudflare's dashboard/API can have incidents (503/504). Retry later;
  don't work around it.
- Cloudflare Web Analytics injects `static.cloudflareinsights.com`; the
  CSP must allow it in `script-src` and `cloudflareinsights.com` in
  `connect-src` (app#64).
- `.page` is HSTS-preloaded: http:// always opens as https.
- Compatibility flags in use: `nodejs_compat` (and
  `global_fetch_strictly_public` in the app). Keep `compatibility_date`
  the same across a repo's Workers.

## When you learn something

Add it here in the same PR, under Pitfalls if it is a trap (see
`levuche-skills`).
