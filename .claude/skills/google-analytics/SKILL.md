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
  a yes. The banner asks only about what is on the page. Before an answer
  the visitor's regional default applies (the client's **Consent** block in
  the console; a client nobody saved it on is denied everywhere): GA4/GTM
  load at once and send cookieless pings; Accept (analytics) sends a
  `consent update` granting `analytics_storage`, marketing grants all four.
  The answer is kept in the `bb_consent` cookie and restored on later pages.
- Website: `saas-provider.tsx` mounts the banner only while
  `useConsentCategories()` has something to ask. Production has Buildbase
  web analytics on (website#26), so the banner shows there.

## The cookie banner's look (Levuche/design#6)

- The banner is Buildbase's (`CookieBanner`, `@buildbase/sdk/react`) inside
  its own `.saas-os-ui` div, so it takes the SDK's `.saas-os-ui` colour
  variables (HSL triplets). Read the SDK's theming doc before styling it.
- **The SDK's dark mode keys off a `.dark` class; Levuche uses
  `data-lv="dark"`.** The website maps it in `globals.css`
  (`[data-lv='dark'] .saas-os-ui`). The app has no `.saas-os-ui` overrides
  (2026-11-29), so its banner and dialogs are Buildbase's slate, light only.
- As shipped it is a full-width strip in the page colour, with 32 to 36 px
  buttons, a 2 px ring and an "off" switch near 1.3:1, and it covers the
  footer. The website's axe check excludes `.saas-os-ui`, so it was never
  checked.
- The SDK's own classes (`.saas-os-ui .h-9`…) are unlayered and two classes
  deep: Tailwind utilities passed in `className` lose to them, so style it
  in plain CSS starting `.saas-os-ui` with one more class. Such rules depend
  on the SDK's markup, so retest after an SDK update.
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
