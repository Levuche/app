---
name: google-analytics
description: Google Analytics 4 and Google Tag Manager on levuche.com and app.levuche.com, loaded through Buildbase Tracking & tags (never hard-coded), with the SDK cookie banner, consent defaults, CSP hosts, Cloudflare Web Analytics, and how to verify in GA Realtime. Use before adding or changing any tag, pixel, analytics goal, cookie banner or CSP host for tags.
---

# Google Analytics and Tag Manager

> Shared skill. Canonical copy: `Levuche/design`
> `.claude/skills/google-analytics/`. Change it there too (see `levuche-skills`).

Official docs: Buildbase `/tracking/overview` and `/tracking/consent`
(via `buildbase`), GA4 `https://support.google.com/analytics/answer/9304153`,
Tag Manager `https://support.google.com/tagmanager`.

## How it is wired

- **No tag id lives in the repos.** Tags (GA4 Measurement IDs `G-…`, GTM
  containers `GTM-…`) are added in the Buildbase console under
  **Settings > Tracking & tags**, then **attached to a sign-in client**
  (User management > Access > Authentication > Settings > Edit on the client
  > Tracking & tags). A tag attached to nothing loads nowhere.
- The website client gets the levuche.com tags; the app client gets the
  app.levuche.com tags. Production clients only, so dev stays untracked.
- Code: the Buildbase provider's `tracking` option (`tracking={{}}`), the
  SDK `CookieBanner`, and a **Cookie settings** entry (website footer, app
  account menu) that calls `openCookieBanner()`.
- Google tags start in Consent Mode with cookies off; other vendors wait for
  a yes. The banner asks only about what is on the page.
- Buildbase's own web analytics is separate (`NEXT_PUBLIC_BUILDBASE_ANALYTICS`
  on the website; Settings > Analytics domains, "Only listed domains").
- Website goals (`src/lib/goals.ts`): `get_started`, `pricing_view`,
  `buy_add_on`, `contact_sent`. Sign-up, login, checkout and payment are
  counted by Buildbase.

## Rules

- Attach **either** the GA4 ID directly **or** a GTM container that holds
  the GA4 tag, not both, or page views count twice. Our recommendation was
  GA4 direct; the owner also attached GTM containers, so don't add a GA4
  tag inside those containers without checking.
- Attaching tags to clients is console-only for a person.
- Every new tag host must be in the Content-Security-Policy
  (`next.config.ts`). The SDK exports the hosts (`TAG_SCRIPT_ORIGINS`).
  The app's policy is enforced only on app.levuche.com and report-only
  elsewhere, so check dev's console for reports before releasing.
- Cloudflare Web Analytics adds `static.cloudflareinsights.com` (script)
  and `cloudflareinsights.com` (connect); both are allowed.
- Update the **Cookies** and **Privacy** legal docs in Buildbase content
  when vendors or cookies change.

## Verify it works

1. Open the live site in a fresh browser, accept analytics.
2. Network: `gtm.js?id=GTM-…` and/or `gtag/js?id=G-…` load, no CSP errors
   in the console.
3. GA4 > Reports > Realtime shows the visit within a minute. A new property
   says "no data in past 48 hours" until the first hit.
4. Buildbase Analytics errors from a single page load where Buildbase's
   requests briefly failed are noise; reload a few times before fixing.

## When you learn something

Add it here in the same PR, under Pitfalls if it is a trap (see
`levuche-skills`).
