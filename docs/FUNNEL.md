# The staff funnel

How many new pages get bought, published and used, week by week. For the
Levuche team only; no creator sees it. Nothing here names a creator: the
database holds only Buildbase ids.

## The steps

| Step            | Where it comes from                                                                             |
| --------------- | ----------------------------------------------------------------------------------------------- |
| Page created    | D1, `sites.created_at`                                                                          |
| Checkout opened | Buildbase web analytics, the `checkout_opened` event (Buy button on the publish screen)         |
| Paid            | Buildbase, the page add-on's purchases (also `purchase` in web analytics when the return lands) |
| Published       | D1, the first `versions.published_at` (publishing needs the page bought)                        |
| Used            | Page stats: Activation below, on `/staff/stats` (app#464)                                       |

Run the D1 part, read only, with:

```sh
npx wrangler d1 execute levuche-app --remote --file docs/sql/funnel.sql
```

It gives, for each of the last 12 weeks by creation date: pages created,
published, published within 7 days, live now, and published then taken
offline or deleted.

A guest (#1108) presses Buy once: `checkout_opened` counts that press,
before the email step, and the checkout opens after the code with no
second press, so a guest is counted once. A guest who starts from Save my
page and goes on to pay from there is not counted.

`checkout_opened` is sent from the browser, so it reaches analytics only
as the visitor's cookie choice allows and undercounts. Read it as a
trend, not an exact number.

## Editor steps in Google Analytics

The app sends these events with the Buildbase SDK's `track()` (#166),
from `src/lib/editor-events.ts`. Like `checkout_opened` they are sent
from the browser, reach Google Analytics only as the creator's cookie
choice allows, and so undercount: read them as trends.

| Event                  | When                                                                                                                    | Props                                                       |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| `site_created`         | the Design tab opens on a new page (`?start=1`), or the editor on a quick copy (`?made=1`, #1110)                       | none                                                        |
| `lead`                 | with `site_created`, once for each page                                                                                 | `source`: `page_started`                                    |
| `guest_started`        | a guest (#1108) opens a quick copy of a showcase, once per guest                                                        | none                                                        |
| `checkout_email_added` | a guest's email code was accepted at Buy or Save my page (#1111): they are an account now                               | none                                                        |
| `guest_move_started`   | a guest whose email already has an account pressed Sign in and keep this page (#1112); the page moves once they sign in | none                                                        |
| `handle_claimed`       | the page's address changed in Settings                                                                                  | none                                                        |
| `block_added`          | a section was added in the editor                                                                                       | `type`, the section's kind                                  |
| `block_removed`        | a section was removed                                                                                                   | `type`                                                      |
| `picture_uploaded`     | a picture was saved, in the editor                                                                                      | `size`: `under_100kb`, `100_500kb`, `500kb_2mb`, `over_2mb` |
| `published`            | a version went live                                                                                                     | `first`: true for version 1                                 |
| `rolled_back`          | an earlier version was made live                                                                                        | none                                                        |
| `went_offline`         | Take your page down was pressed                                                                                         | none                                                        |
| `preview_link_shared`  | a preview link was made in Settings                                                                                     | none                                                        |
| `short_link_created`   | a short link was made                                                                                                   | none                                                        |

No prop holds page text, a link, a name or an email. In Google Analytics,
a funnel exploration "site_created > checkout_opened > published" shows
where new creators stop.

## The guest funnel from ads

Ad visitors start as guests (#1108, [AUTH.md](AUTH.md)): no email until
Buy. Read these steps in order, week by week; each comes from the event
in the first column.

| Step                   | Sent by                                                                                                            | Meta event (Buildbase Tracking & tags)                     |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------- |
| Ad click               | the ad, landing on a permanent showcase with its tracking ids; the app's tags load there (showcase-tags.tsx)       | PageView (the ad's own click too)                          |
| `guest_started`        | the browser, once per guest, when the quick copy opens (#1110)                                                     | a custom event, browser only (owner's choice, 17 Dec 2026) |
| `site_created`         | the browser, the editor on the quick copy (`?made=1`)                                                              | none                                                       |
| `lead`                 | the browser, with `site_created`, once for each page                                                               | Lead: what ads aim for                                     |
| `checkout_email_added` | the browser when the code is accepted (#1111); Buildbase sends `user.registered` from the guest at the same moment | CompleteRegistration, if mapped                            |
| `checkout_opened`      | the browser, the Buy press (a guest presses once; the checkout opens after the code)                               | InitiateCheckout, if mapped                                |
| `purchase`             | Buildbase from the Stripe session, and the browser on return                                                       | Purchase                                                   |
| `published`            | the browser, the first publish                                                                                     | none                                                       |

A guest who signs in with an account they already have sends
`guest_move_started` in place of `checkout_email_added` (#1112), then
`checkout_opened` from their own account. Guests who never give an email
are removed by Buildbase after 30 idle days, with their unpublished pages
(#1113), so a page created that never reaches `checkout_email_added`
leaves no address behind.

`lead` is a standard event, which the SDK passes to the ad tags by itself (Meta
calls it Lead); our own names, like `site_created`, go to analytics only. The
affiliate form sends `lead` too, with `source` `affiliate_form`. The rest of
Meta's mapping lives in Buildbase's Tracking & tags, not in the app: the
app only names the events. Being browser events, they undercount as the
cookie choice allows; read them as a trend.

## Visits from creator pages

Links from levuche.page to levuche.com and the app carry
`utm_source=levuche_page&utm_medium=creator_page`, with `utm_campaign`
naming the link (made_with, terms, privacy, cookies, report, claim,
learn_more, logo, badge: the floating "Get your own page" badge, whose link also
carries `like=<handle>`) and `utm_content` the site's handle ([SITES.md](SITES.md)).
A signed-out visitor from the badge sees the public "Inspired by @handle"
screen (`/new?like=` rewritten to `src/app/like/[handle]`), and sign-in
brings them back to `/new` with the `utm_*` tags, any `ref`, `like`, the
`name` they typed and `look=fresh` if they chose it (`newPageAddress`).
Buildbase events: `start_from_page` and `start_fresh_from_page` on that
screen, `create_from_page` on Make a page, none with a handle. A page made
from it keeps the source site in `sites.inspired_by` (both starts), and the
source page's Settings > Footer shows the count. Levuche pays no reward for the
badge itself (owner's choice, 8 Dec 2026), but since 16 Dec 2026 (owner's
pick) a page whose owner joined the affiliate program carries the owner's
code on its badge and "Made with Levuche" (`ref=<code>`, `sites.badge_ref`),
so a page made through them counts as the owner's referral in the program.
The Levuche affiliate program (#571,
`/affiliates`) pays on what a customer an affiliate brought pays Levuche
(the page and its add-ons): Buildbase ties the customer at their first
such payment, from the `?ref=` the SDK (1.13 and later) sends at sign-in.
In Google Analytics on levuche.com and the app, filter by session source
`levuche_page` to see how many visitors come from creator pages, from
which link and which page, and how many go on to sign up.

## Definitions

- **Add-on conversion:** pages created in a week that were paid for
  within 7 days, and, separately, checkouts opened that were paid.
- **Publish rate:** pages published within 7 days of being created.
- **Activation:** a published page with at least 10 views and 1 link
  click (a link press or a short-link click) within 7 days of its first
  publish. Measured on `/staff/stats` (app#464, `readStaffStats` in
  `src/lib/staff-stats.ts`) from D1's daily page stats
  ([ANALYTICS.md](ANALYTICS.md)), for pages first published in the chosen
  range; deleted pages aren't counted. A page published in the last 7
  days may still become activated.
- **Churn:** a page published, then taken offline or deleted within 30
  days of its first publish.
