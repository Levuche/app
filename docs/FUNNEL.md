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
| Used            | Page stats, once they exist: see Activation below                                               |

Run the D1 part, read only, with:

```sh
npx wrangler d1 execute levuche-app --remote --file docs/sql/funnel.sql
```

It gives, for each of the last 12 weeks by creation date: pages created,
published, published within 7 days, live now, and published then taken
offline or deleted.

`checkout_opened` is sent from the browser, so it reaches analytics only
as the visitor's cookie choice allows and undercounts. Read it as a
trend, not an exact number.

## Visits from creator pages

Links from levuche.page to levuche.com and the app carry
`utm_source=levuche_page&utm_medium=creator_page`, with `utm_campaign`
naming the link (made_with, terms, privacy, cookies, report, claim,
learn_more, logo) and `utm_content` the site's handle ([SITES.md](SITES.md)).
In Google Analytics on levuche.com and the app, filter by session source
`levuche_page` to see how many visitors come from creator pages, from
which link and which page, and how many go on to sign up.

## Definitions

- **Add-on conversion:** pages created in a week that were paid for
  within 7 days, and, separately, checkouts opened that were paid.
- **Publish rate:** pages published within 7 days of being created.
- **Activation:** a published page with at least 10 views and 1 link
  click within 7 days of its first publish. Needs page stats (Phase 1).
- **Churn:** a page published, then taken offline or deleted within 30
  days of its first publish.
