# Bots and floods (#548)

Cloudflare bills a Worker request whether a person, a crawler or an attacker
sent it. This page says which free Cloudflare settings keep bots and floods
off creator pages and the app, what must never be blocked, and what to do
when one page is attacked. Zone settings are the owner's; nothing here is
set by a deploy.

Facts below are from Cloudflare's docs as read on 21 Dec 2026, with the page
named in each part. Read them again before changing a setting: they move.

## What must never be blocked

- **Link preview fetchers**, which draw the sharing picture in chat apps
  and social posts (WhatsApp, iMessage, Slack, Discord, X, Facebook,
  LinkedIn, Telegram).
- **Search engines** (Googlebot, Bingbot and the like).
- **Pings and clicks** that browsers send from a page (`sites/src/pings.ts`,
  `/go/`), form sends, buy presses and downloads.
- **Buildbase's webhooks** into the app (`/api/webhooks/buildbase` on
  `app.levuche.com`). They come from servers, so any bot check that
  challenges servers breaks sign-up, billing and orders.

## The settings, zone by zone

### `levuche.page` (creator pages)

1. **AI crawlers.** Security > Settings, filter "Bot traffic", **AI Crawler
   and Agent access policies**: Search **Allow**, Agent **Allow**, Training
   **Block**. This matches the `Content-Signal: search=yes, ai-input=yes,
ai-train=no` that the website and creator pages' `robots.txt` already
   send (`src/lib/robots.ts`). Free on every plan (Cloudflare, "AI Crawler
   and Agent access policies" and the 1 Jul 2026 changelog). Leave
   "Block on pages with ads" off: creator pages carry no ads.
2. **Rate limiting rule.** Security rules > Create rule > Rate limiting
   rules. The Free plan allows one rule per zone, counts by IP only, over
   10 seconds, with a 10-second timeout, and its expression may use Path
   and Verified Bot (Cloudflare, "Rate limiting rules", availability
   table). The zone's one rule may already exist (it did on 21 Dec): edit
   it to these values rather than adding one. Set:
   - Name: `One address flooding pages`
   - When: `not cf.client.bot` (verified bots, search engines and most
     preview fetchers, are never counted)
   - Rate: 100 requests in 10 seconds from one IP
   - Then: **Block**, for the 10-second timeout the plan allows. Block is
     the only action the Free plan's dashboard offers for this rule, as
     the owner found on 21 Dec, though Cloudflare's docs list challenges
     too.

   One person opening pages makes a handful of requests a page, so 100 in
   10 seconds is far above any person. A phone network that puts many
   people behind one address can still reach it on a busy page, and then
   everyone on that address is blocked for 10 seconds. If Security >
   Events shows blocks from a phone network rather than from a script,
   raise the rate. Cloudflare answers blocked requests itself, before the
   Worker, so they aren't billed as Worker requests.

3. **Bot Fight Mode: not yet.** It challenges "simple bots from cloud
   hosting providers and headless browsers" across the whole zone, and on
   the Free plan it **can't be skipped** by any rule (Cloudflare, "Bot
   Fight Mode": "You cannot bypass or skip Bot Fight Mode using WAF custom
   rules or Page Rules"). Cloudflare's docs don't say whether it lets link
   preview fetchers through, and many of those run on cloud hosts. Turn
   it on only as a trial: switch it on, run the live check below at once,
   and switch it off if any preview, ping or form fails. Write the result
   here.

### `levuche.com` (the website, the app and `sites-dev`)

1. **AI crawlers**: the same as `levuche.page`.
2. **Rate limiting rule**: the same rule, with the webhook left out:

   ```text
   not cf.client.bot and not starts_with(http.request.uri.path, "/api/webhooks/")
   ```

   The app's own limits (`AUTH_LIMITER` and the rest in
   `wrangler.jsonc`) still apply behind it.

3. **Bot Fight Mode: off, and keep it off.** It would challenge
   Buildbase's webhooks, and on the Free plan no rule can exempt them.

### Answering from cache before the Worker

Not worth doing now. Workers on a route run before Cloudflare's cache, and
zone Cache Rules don't apply to them (Cloudflare, "How the cache works" and
"Workers Cache"). Workers Cache can answer before the Worker runs, but a
hit is still billed as a request (only the CPU time is saved), and turning
it on makes the app's static asset requests billable, which are free today
(Cloudflare, "Static Assets: billing and limitations"). Creator pages
already keep each drawn version in the Cache API (`sites/src/serve.ts`), so
a repeat visit costs a request and little CPU. Look again if CPU time, not
requests, becomes the larger part of the bill (#549 shows both).

### Bots and fair use

Robots, previews and prefetches never count as visits (`isPerson` in
`sites/src/stats.ts`), so page stats don't hold them against a creator.
Counting each page's monthly use, with bots kept apart, is #539.

## The live check after a change

Run it on production right after changing any setting above, from a
phone and a laptop on different networks:

1. Share a creator page in WhatsApp, Slack, X and LinkedIn: each shows the
   page's sharing picture and title. Paste the link in the preview tools
   where they exist (Facebook's Sharing Debugger, LinkedIn's Post
   Inspector).
2. Google's URL Inspection (Search Console) for one creator page says the
   page can be fetched.
3. Press a link on a creator page and open its Stats tab after the nightly
   job: the click is there.
4. Send a test form answer and press Buy on a test page.
5. Sign in to the app and open Billing (Buildbase's webhook still reaches
   the app: a new order shows).
6. From a laptop, this shows the later requests answered by Cloudflare
   (429) instead of 200:

   ```sh
   for i in $(seq 120); do curl -s -o /dev/null -w "%{http_code}\n" https://<handle>.levuche.page/; done | sort | uniq -c
   ```

## When one page is attacked

Signs: Cloudflare's alert on the sites Worker's requests or errors, a spike
for one handle on the staff Growth view, or a creator writing in.

1. **Who acts.** The owner, or whoever has Cloudflare access that day.
2. **Look.** Security > Analytics on `levuche.page`, filtered to the
   page's host: the addresses, countries and user agents sending most.
3. **Slow it.** Change the rate limiting rule to match only that page's
   host (`http.host eq "<handle>.levuche.page"`) and lower the rate to 30
   in 10 seconds. One rule is all the Free
   plan has, so this takes it off every other page until you put it back.
4. **Stop it.** If it keeps on, Security > Settings > **I'm Under Attack
   mode** for the zone challenges every visitor to every creator page,
   previews included, so keep it on for as short a time as you can.
5. **Tell the creator.** An email in plain words: their page had a burst
   of automated visits, it's handled, visits from bots don't count toward
   their stats, and nothing is needed from them.
6. **Undo.** Put the rule back as in "The settings" above, turn Under
   Attack mode off, run the live check, and write what happened below.

## Settings log

| Date        | Zone           | Setting                                                                                                                                                                                                                                                                                                                                                           | Who                   | Live check                                                                                                                                                                                                                                                                                                                |
| ----------- | -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 21 Dec 2026 | `levuche.page` | AI crawlers: Search Allow, Agent Allow, Training Block (Training was Allow). Bot Preference Sync was already on, so `robots.txt` now opens with Cloudflare's own block for training crawlers. Bot Fight Mode left off. Rate limiting rule not changed: the Free plan offers only Block for it, not Managed Challenge, so the owner kept the zone's existing rule. | Owner, through Claude | Step 2 passed (URL Inspection live test: available to Google). Step 3: a link was pressed and its ping answered 204; the Stats look waits for the nightly job. Steps 1, 4 and 5 not run yet (sharing in chat apps, a test form answer and Buy, a new order). Step 6 not run, since the rate limiting rule wasn't changed. |
| 21 Dec 2026 | `levuche.com`  | AI crawlers: Search Allow, Agent Allow, Training Block (Training was Allow). Bot Preference Sync was already on, as above. Bot Fight Mode left off. Rate limiting rule not changed, for the same reason.                                                                                                                                                          | Owner, through Claude | The same run as the row above.                                                                                                                                                                                                                                                                                            |
