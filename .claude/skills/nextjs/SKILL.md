---
name: nextjs
description: Next.js 16 App Router as the Levuche app and website run it on Cloudflare Workers through OpenNext - versions, commands, getCloudflareContext bindings, force-dynamic, server actions, unauthorized(), metadata, security headers and the CSP (enforced only in production), next-themes and keep_names, transpiling @levuche/ui and kit, Tailwind 4 @source, shadcn on the website. Use before changing next.config.ts, routes, layouts, server actions, headers, metadata or anything that builds with OpenNext.
---

# Next.js on Cloudflare (OpenNext)

> Shared skill. Canonical copy: `Levuche/design` `.claude/skills/nextjs/`.
> Change it there too (see `levuche-skills`).

Official docs: `https://nextjs.org/docs` (App Router),
`https://opennext.js.org/cloudflare`, React `https://react.dev`. Check the
version you're on: Next `16.4.6`, React 19 (exact pins), Tailwind 4,
`@opennextjs/cloudflare` ^1.20, wrangler ^4, Node 22 (`nvm use`).

## Commands (app and website)

| Command                      | What                                                    |
| ---------------------------- | ------------------------------------------------------- |
| `npm run dev`                | `next dev --turbopack` on :3000, with bindings          |
| `npm run check`              | lint + Prettier check + typecheck (before every push)   |
| `npm run build`              | plain Next build (website `prebuild` writes `_headers`) |
| `npm run cf:build`           | OpenNext Workers build (what deploys)                   |
| `npm run cf:preview`         | run the Workers build locally                           |
| `npm run cf:deploy` / `:dev` | deploy by hand; prefer the Deploy workflow              |

`npm ci` installs from the lockfile; ask the owner before installing in a
session that hasn't been told to.

## Cloudflare specifics

- `next.config.ts` calls `initOpenNextCloudflareForDev()` so `next dev`
  sees bindings. Off the Worker (`next start`, e2e) bindings don't exist:
  code must cope (rate limit passes).
- Read bindings with `getCloudflareContext({ async: true })` from
  `@opennextjs/cloudflare` (app helpers `database()`, `fileBucket()` in
  `src/lib/sites.ts`).
- `wrangler.jsonc` keeps `"keep_names": false`: Next inlines next-themes'
  no-flash script where esbuild's `__name` helper doesn't exist. Turning
  it on breaks theme loading.
- Flags `nodejs_compat`, `global_fetch_strictly_public`.
- `NEXT_PUBLIC_*` values are inlined at build time; the deploy workflow
  sets them per environment. Secrets are read only on the server, only where
  used.

## App Router patterns we use

- **Auth**: `experimental.authInterrupts` + `unauthorized()` →
  `unauthorized.tsx` (401). `not-found.tsx`, `error.tsx` (and website
  `global-error.tsx`) keep the shell.
- **Server actions** in a route's `actions.ts` (`'use server'`): take
  `FormData` with a hidden id, re-check permission, then
  `revalidatePath(..., 'layout')` and `redirect('...?done=<outcome>')`;
  the page shows the outcome in a `role="status"` line. Editor actions
  return `{ ok } | { error }` instead of throwing. Forms work without JS.
- **`force-dynamic`** on pages that read Buildbase (website home, pricing,
  blog, docs, legal, sitemap) so `npm run build` never calls Buildbase.
- **Metadata**: Next doesn't deep-merge `openGraph`, `twitter`,
  `alternates` from the layout; the website always uses
  `pageMetadata({ path, title, description })`. Title template
  `%s | Levuche`.
- `'use client'` only for state, effects or browser APIs.
- Theme: `next-themes` with `attribute="data-lv"`, `defaultTheme="system"`,
  `disableTransitionOnChange`; `<html suppressHydrationWarning>`.
- Fonts with `next/font` (Sora → `--font-sora`).

## Shared packages and CSS

```ts
// next.config.ts
transpilePackages: ['@levuche/kit', '@levuche/ui'],
```

```css
@import 'tailwindcss';
@import '@levuche/kit/theme.css';
@import '@levuche/ui/tokens.css';
@source '../../node_modules/@levuche/ui/src';
```

Without the `@source` line Tailwind never sees block classes. The app's
levuche.page Worker has its own Tailwind entry (`sites/src/site.css`) with
explicit `@source` lines; add any new component file the live pages draw.

Website UI is shadcn/ui (`components.json` new-york, lucide icons) in
`src/components/ui/`; add with `npx shadcn@latest add <name>`, then give it
Levuche shapes (pill buttons, 12 px fields, `min-h-control`). Browser data
goes through TanStack Query hooks (`src/hooks/`).

## Security headers and CSP

Both apps set in `next.config.ts`: CSP with `report-uri /api/csp-report`
and `report-to csp`, `Reporting-Endpoints`, HSTS 2 years, `nosniff`,
`X-Frame-Options: DENY`, `frame-ancestors 'none'`, strict
`Permissions-Policy`, `poweredByHeader: false`.

- The CSP is **enforced only on the production host** (app:
  `NEXT_PUBLIC_APP_URL === 'https://app.levuche.com'`; website: indexable
  build) and report-only elsewhere. A missing host passes dev and breaks
  production: read dev's console and `csp-violation` logs before release.
- Tag hosts come from `TAG_SCRIPT_ORIGINS` (`@buildbase/sdk/tracking`);
  Stripe hosts in the app; Cloudflare Web Analytics
  (`static.cloudflareinsights.com` script, `cloudflareinsights.com`
  connect).
- The website has no `media-src`, so outside `<video>` hosts in markdown are
  blocked in production. Buildbase assets take images only, so a video
  lives on some other host: confirm its exact host from a real post before
  adding it, and test the header value in `e2e/site.spec.ts`.
- Static files in `public/` bypass the Worker, so `next.config.ts` headers
  don't reach them (the website writes `public/_headers`, never committed).
- Host checks must be exact: `host === 'levuche.com' ||
host.endsWith('.levuche.com')` (CodeQL flagged a bare `endsWith`). Compare
  URLs by `origin`.

## Pitfalls

- tailwind-merge (kit `cn`) only knows kit/ui presets; keep the app's own
  presets out of `cn()`.
- App files under `src/lib` that `node --test` imports must run in plain
  Node: relative imports with `.ts` extensions, no Next imports. Put
  Next-dependent wrappers in a separate file.
- Hydration: format numbers and dates with a fixed locale until hydrated.
  Even a fixed locale can differ between Node and browsers (Node 22 writes
  en-GB September as "Sept"); for a date that must match, use a fixed month
  list in UTC.
- Upgrading Next or React: exact pins; held-back majors are listed in each
  repo's `dependabot.yml`.

## When you learn something

Add it here in the same PR (see `levuche-skills`).
