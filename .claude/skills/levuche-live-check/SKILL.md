---
name: levuche-live-check
description: How to prove a Levuche change works on the real sites after merge or release - which address shows what, waiting for the deploy run, getting past Cloudflare Access, signed-in checks, phone/tablet/desktop and light/dark, CSP console checks, levuche.page states, health endpoints, indexing checks, and how to report what you saw. Use after any merge into dev or main, before saying something is done or fixed, and when the owner reports a bug on a live page.
---

# Checking it live

> Shared skill. Canonical copy: `Levuche/design`
> `.claude/skills/levuche-live-check/`. Change it there too (see
> `levuche-skills`).

"Done" means seen working on the real site, not "CI is green". Say what you
saw, where and when; say plainly what you couldn't check.

## Which address shows what

| Address                                  | Shows                       | Notes                                   |
| ---------------------------------------- | --------------------------- | --------------------------------------- |
| `levuche.com`                            | website `main`              | indexable, CSP enforced                 |
| `dev.levuche.com`                        | website `dev`               | Access, noindex, CSP report-only        |
| `app.levuche.com`                        | app `main`                  | CSP enforced                            |
| `app-dev.levuche.com`                    | app `dev`                   | Access, CSP report-only                 |
| `pr-<n>-levuche-*-dev.<sub>.workers.dev` | a PR's preview              | never signed in (cookie is levuche.com) |
| `<handle>.levuche.page`, `levuche.page`  | live creator pages, intro   | from app `main`                         |
| `sites-dev.levuche.com/<handle>`         | creator pages from dev data | noindex                                 |
| `storybook.levuche.com`                  | ui Storybook from `dev`     | public                                  |

## Steps

1. **Wait for the deploy.** Find the "Deploy to Cloudflare" run for the
   merge commit and check it finished green. A console paste or screenshot
   from before the run finished shows the old code; compare times.
2. **Open the page the change is about**, in a fresh state:
   - Signed-in screens: on app-dev or app, not on a preview. Use a site the
     owner made for testing, or ask them to; never change a real creator's
     site.
   - Signed-out and levuche.page: any browser.
3. **Look at it the way the PR said to check it**, then: light and dark,
   phone (390) and desktop (1440), keyboard focus visible, nothing scrolls
   sideways, no console errors.
4. **Read the console for CSP reports** on dev (report-only there) before a
   release; they become blocked requests in production. Also Workers >
   the Worker > Observability, search `csp-violation`.
5. **Report**: what you checked, on which address, at what time, and the
   result. Name anything you couldn't check and why.

## Getting in

- **Cloudflare Access** guards dev.levuche.com, app-dev and previews. A
  plain fetch gets a 302 to the Access login. CI passes with the service
  token headers (`CF-Access-Client-Id`/`-Secret` from repo secrets); an agent
  never sees those values. Use a browser the owner is signed in to.
- **The agent container's network** may not reach the Levuche hosts at all
  (proxy). Don't conclude a site is down from a container fetch; use a
  browser.
- **Browsers:** the cloud browser works for public pages
  (levuche.com, levuche.page). Signed-in app screens need the owner's
  Chrome (their session) or the owner checking themselves.
- The app sends `frame-ancestors 'none'`, so you can't iframe it to fake a
  phone width; resize the window or use the device toolbar. If the window
  can't shrink, say phone widths weren't checked.
- Sharing screenshots from the owner's Chrome may not be possible; describe
  what you saw in words.

## Quick checks without a browser

- App health: `GET /api/health` → 200 (302 means Access answered).
- Website indexing: `node scripts/check-indexing.mjs <base> production|private`
  (production must be indexable with a sitemap; dev and previews noindex).
- levuche.page: `npm run sites:speed <address>` in the app times first and
  cached requests; a cached response has `X-Levuche-Cache: hit`.

## levuche.page states to expect

Intro at `levuche.page`; "This address is free" (404) for an unclaimed
handle with "Make it yours" opening the app's `/new?handle=`; "Not live
yet" (404) until a paid publish; "Not available" (404) when offline or
paused; "Page removed" (410). Details in the app's `app-sites` skill.

## Pitfalls

- A 404 network line for Buildbase plan groups on the Billing screen is
  expected while we sell only the add-on.
- One-off Buildbase analytics errors on a single load are noise; reload.
- Production checks of buying need the owner's yes (real money); see
  `stripe-checkout`.
- After DNS or a new custom domain, the certificate can take minutes; the
  deploy smoke test only warns.

## When you learn something

Add any new way in, address or false alarm here in the same PR (see
`levuche-skills`).
