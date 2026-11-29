---
name: app-sites
description: The levuche.page Worker in the app repo (sites/) - how a request becomes a creator page, every visitor state and its HTTP code, the version-keyed cache, the strict no-script CSP, the separate Tailwind build, in-app browser bar, robots and sitemap, reports link, local dev and deploy. Also how creator pages are drawn (CreatorPage, pageBlocks, beside vs column frames) everywhere in the app. Use before changing anything a visitor sees on levuche.page or how pages are drawn.
---

# Creator sites on levuche.page

Doc: `docs/SITES.md` "Serving sites" (#23, #69, #71). Code: `sites/src/`.
Cloudflare side (routes, DNS, token) is in `cloudflare`.

## Files

| File                  | Role                                                                           |
| --------------------- | ------------------------------------------------------------------------------ |
| `sites/src/worker.ts` | `fetch` → `serve(...)`; on throw logs and returns `failed()`                   |
| `serve.ts`            | routing, state lookup, cache, headers; no React (`serve.test.ts`)              |
| `locate.ts`           | host/path → `{ handle, path, base }`; `isApex`                                 |
| `render.tsx`          | `renderToStaticMarkup` of `CreatorPage` + intro and missing pages; inlines CSS |
| `visitor.ts`          | security headers, in-app browser detection, robots, sitemap                    |
| `site.css`            | Tailwind entry with explicit `@source` lines                                   |
| `build-css.mjs`       | builds `sites/generated/site.css` (gitignored)                                 |

## Request → page

1. GET/HEAD only (else 405).
2. Bare `levuche.page`, `www`, or the dev host's `/` → the Levuche intro
   ("Get started" into the app, "Learn more" on levuche.com). Cache 5 min.
3. Not a valid handle address → "No page here" (404).
4. `findSite(db, handle)`:

| State      | Shows                                                         | HTTP |
| ---------- | ------------------------------------------------------------- | ---- |
| `free`     | "This address is free" + "Make it yours" (app `/new?handle=`) | 404  |
| `none`     | reserved: "No page here"                                      | 404  |
| `not-live` | "Not live yet"                                                | 404  |
| `offline`  | "Not available" (owner took it offline)                       | 404  |
| `paused`   | "Not available"                                               | 404  |
| `removed`  | "Page removed"                                                | 410  |
| `no-page`  | live site, unknown path: "Page not found"                     | 404  |
| `error`    | "Something went wrong", Try again                             | 500  |

Non-live states: `no-store`, `noindex`, Levuche wordmark to levuche.com. 5. Live: drawn from the live version's snapshot, static HTML, **no
JavaScript**, CSS inlined. Footer "Made with Levuche" and "Report this
page" (`${APP_URL}/report/<handle>`, `nofollow`). 6. Cache: Cache API key includes handle, live version, path, in-app flag
and `BUILD_ID`; weak ETag; `max-age=0, must-revalidate`; header
`X-Levuche-Cache: hit`. A publish or rollback changes the version, so
nothing is ever purged by hand. 7. In-app browsers (Instagram, TikTok, …) get an "open in your browser" bar.

## Security

CSP `default-src 'none'; style-src 'unsafe-inline'; img-src https: data:;
media-src https:; base-uri 'none'; form-action 'none'; frame-ancestors
'none'` plus HSTS, nosniff, COOP, CORP. No cookies; the app's cookie never
reaches levuche.page. A live page can't run scripts, so interactive blocks
(Back to top, forms) don't work there yet.

## Drawing creator pages (shared by editor, overview, draft, live)

- `src/components/creator-page.tsx` `CreatorPage({ blocks, frame, theme,
layouts, preview })` inside `CreatorTheme`.
- Frames (`src/lib/page-layout.ts`): `beside` (default; ui `SiteGrid`,
  profile column sticky on tablet/desktop, stacked on phone) and `column`
  (ui `SitePage`).
- `src/components/page-blocks.tsx` `pageBlocks(blocks)` → `readyProps`
  (safe links, https or uploaded pictures, unfinished items dropped; a
  block missing required fields is left off the live page).
- `preview` renders a `div`, not `main`.

## The separate CSS build

Live pages use `sites/src/site.css`, not the app's `globals.css`. If a live
page starts using classes from a new app component, add that file to the
`@source` lines there, or the classes won't exist on levuche.page. Run
`npm run sites:css` before `npm run sites:dev`.

## Local and deploy

- `npm run sites:dev` builds the CSS and runs `wrangler dev --env dev`.
  `npm run sites:build` is CI's dry run.
- Deploy runs from `deploy.yml` with `--var BUILD_ID:<sha>` so old cached
  HTML isn't reused. The sites Worker reads the app's D1 and has no
  `migrations_dir`; the app's deploy migrates.
- Dev: `sites-dev.levuche.com/<handle>` (`SITES_PATH_HOST`), noindex.
- Speed: `npm run sites:speed <address>`.

## Pitfalls

- Bare `levuche.page` needs its own route and DNS record (d0582b3).
- The sites Worker can't ask Buildbase about payment; it trusts `live`,
  which only a paid publish sets. Refunds don't take a page down yet.
- Live pages run no JavaScript; don't ship a block feature that needs it
  without a plan for live pages.

## When you learn something

Add it here in the same PR (see `levuche-skills`).
