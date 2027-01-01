# Deploying to Cloudflare

The app runs on Cloudflare Workers, built with OpenNext and deployed by
GitHub Actions, the same way as the website (Levuche/website, docs/DEPLOY.md).

| Address                                          | Serves                                 | Deployed from                |
| ------------------------------------------------ | -------------------------------------- | ---------------------------- |
| `app.levuche.com`                                | The app (Worker `levuche-app`)         | `main`                       |
| `app-dev.levuche.com`                            | The dev app (Worker `levuche-app-dev`) | `dev`                        |
| `pr-<n>-levuche-app-dev.<subdomain>.workers.dev` | One pull request's preview             | each pull request into `dev` |

- `.github/workflows/ci.yml` checks, builds and tests every pull request and
  every push to `dev`, `main` and `docs/` branches (once per change, not
  twice). It needs no secrets. The checks, the build and six parts of the
  end-to-end tests run side by side (about 12 minutes in all). A push to
  `dev` or `main` whose code is exactly what its pull request's run already
  passed on (the same git tree, so the base didn't move before the merge)
  isn't tested again: its run passes in about a minute ("Already tested"),
  and the deploy below starts at once. Any other merged commit is tested in
  full.
- `.github/workflows/deploy.yml` runs that CI on each merge into `dev` or
  `main`, deploys the branch when it passes, then checks `/api/health`. A
  newer merge cancels the older one's tests, so merges close together end in
  one deploy, of the newest. A deploy that has begun always finishes.
- `.github/workflows/stop-old-runs.yml` cancels what is still waiting or
  running for a branch when the branch is deleted, or its pull request is
  merged or closed.
- `.github/workflows/preview.yml` uploads each pull request into `dev` as a
  preview version of the dev Worker, posts the link on the pull request and
  runs the end-to-end tests against it.

Every page sends `noindex` and `robots.txt` blocks every crawler: the app is
for signed-in creators, not for search. On `app.levuche.com` only,
`robots.txt` allows the public agent files (`/.well-known/`,
`/mcp/server-card`, `/api/agent/tools`), so agents' fetch tools can read
them ([AGENTS.md](AGENTS.md)); app-dev and previews block everything.

Nothing secret goes in the repo. Don't also connect the repo to Cloudflare's
own Git builds (Workers Builds), or every push would deploy twice.

## Before the first merge into dev

1. **Environments,** in `Levuche/app` > **Settings** > **Environments**:
   create `development` (deploys only from `dev`), `production` (deploys only
   from `main`; add yourself as a required reviewer if production should wait
   for your click), `preview` and `backup` (only from `dev`).
2. **Their secrets,** each environment's own:
   [Workflow settings](#workflow-settings).
3. **Repository variable** `CLOUDFLARE_ACCOUNT_ID` (**Settings** > **Secrets
   and variables** > **Actions**): the account id (not secret).

4. **R2 for pictures** (#24). Turn on R2 in the account (Cloudflare
   dashboard > R2), then make the two buckets the Workers use:

   ```sh
   npx wrangler r2 bucket create levuche-files-dev
   npx wrangler r2 bucket create levuche-files
   ```

   A deploy fails until its bucket exists.

5. **The terms archive** (#1550): two more buckets, made once by the
   owner. See [Terms archive](#terms-archive).

The learners' database needs no step: each branch's deploy makes its own the
first time, with the key that already applies the migrations (D1 Edit), and
finds it by name from then on ([DATABASE.md](DATABASE.md#two-databases)).
Don't make or rename one by hand.

The first deploy of each branch creates its Worker and its custom domain on
the `levuche.com` zone. A new domain's certificate can take a few minutes.

## Workflow settings

Each workflow uses settings made for one job in one environment. They are
secrets of the GitHub environment its job names, never of the repository:

| Environment   | Secrets                                                         | Used by                                                                                                         |
| ------------- | --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `development` | `CLOUDFLARE_API_TOKEN`, `R2_ITEMS_KEY_ID`, `R2_ITEMS_SECRET`    | deploy.yml on `dev`, data-script.yml for dev, font-checker.yml and course-checker.yml for dev                   |
| `production`  | the same three names, with their own values                     | deploy.yml on `main`, data-script.yml, font-checker.yml and course-checker.yml for production, fonts.yml upload |
| `preview`     | `CLOUDFLARE_API_TOKEN`                                          | preview.yml                                                                                                     |
| `backup`      | `CLOUDFLARE_BACKUP_TOKEN`, `R2_ITEMS_KEY_ID`, `R2_ITEMS_SECRET` | backup.yml, both jobs                                                                                           |

The scripts read and write private buckets with the `R2_ITEMS_*` pair, over
R2's S3 API (`scripts/r2-items.mjs`). Buckets, their lock, lifecycle and CORS
rules, and new Workers are made once by the owner, from their own terminal
or the dashboard, never by a workflow. nightly.yml needs none of these: it
only reads public answers. `src/test/r2-items.test.ts` checks that every job
that uses them names its environment. What each one is made for is with the
team.

## Terms archive

Every text a person can agree to is kept for good, by its sha256, before
anyone can agree to it (#1550): each version of levuche.com's legal pages
(the Seller terms, "Buying from a creator", the fans' terms, the Terms, the
fee page, the Creator rules and the rest of `legal/` in Buildbase), the
words of each box a buyer ticks, and each fee rule a creator was shown. A
hash a record keeps (`consents`, `buyer_consents`, `fan_agreements`,
`sale_confirmations`, `order_origins`) then opens as it was that day. A
creator's own policies are never kept there (P1-67).

- **Where:** the R2 bucket bound as `TERMS_ARCHIVE` in `wrangler.jsonc`:
  `levuche-terms-archive` for production, `levuche-terms-archive-dev` for
  dev. An object is the exact text that was hashed, at `texts/<sha256>`,
  with its kind, slug and version as metadata
  (`src/lib/text-archive.ts`).
- **Write-once:** nothing in the code deletes there
  (`src/lib/text-archive.test.ts` fails if anything does), a write puts
  only where nothing is (`If-None-Match: *`), and the bucket's lock rule
  refuses any overwrite or delete, whoever asks.
- **Every deploy** runs `scripts/archive-legal.mjs <dev|production> --write
--deploy` before the database and the Workers. It keeps each version the
  code lists (`SELLER_TERMS_VERSIONS`, `BUYING_TERMS_VERSIONS`,
  `FAN_TERMS_VERSIONS`), each box's words (`BOX_TEXTS`) and what Buildbase
  publishes now. A version's text comes from Buildbase or, before it's
  published, from levuche.com's drafts (`content/legal-drafts` in
  Levuche/website, on `main`, on `dev` and at each commit in `DRAFT_REFS`,
  `scripts/archive-terms.ts`), and only when its own hash is the one listed.
  When a new draft replaces one whose version no production deploy has kept
  yet, add the commit that still has the old one there. The
  deploy **stops, red,** while the archive can't be reached, while the
  bucket has no lock rule that keeps every text for good, or while a listed
  version has no text anywhere, unless it's one of `LOST_TEXTS`
  (`scripts/archive-terms.ts`). On dev a listed version with no text is a
  warning, not a stop: dev's Buildbase publishes the next version before
  its release, so an older one is often only in production's Buildbase
  (Dec 26: Seller terms 1.2). Production still stops for it. Nothing is
  written before the lock rule
  is there. Wrangler makes a bound bucket that's missing by itself, with no
  rule, which is why the bucket alone isn't enough.
- **When someone agrees,** the app keeps the text and the fee rule first:
  Start selling's Agree, the Home card's Agree, a fan joining a program and
  a sale card's Put on sale. Without the archive, nothing is recorded.
- **Once, by hand:** Actions > **Run a data script** > `archive-legal`
  keeps every version levuche.com has listed and every hash the records
  keep. Its report's `missing` is the owner's list: hashes whose text was
  found nowhere, with the tables that keep them (never a row).

### Owner's steps, before this is merged into dev

A deploy stops while its bucket is missing or has no lock rule, so make
both first, from a machine signed in to the levuche.com account
(`npx wrangler login`). `levuche-terms-archive-dev` may already exist: the
first pull request with the binding uploaded a preview of the dev Worker,
and Wrangler made the missing bucket then, empty and with no lock rule. Skip
its `create` line if so, but never its lock rule.

```sh
npx wrangler r2 bucket create levuche-terms-archive-dev
npx wrangler r2 bucket create levuche-terms-archive
npx wrangler r2 bucket lock add levuche-terms-archive-dev keep-forever "" --retention-indefinite
npx wrangler r2 bucket lock add levuche-terms-archive keep-forever "" --retention-indefinite
```

Or in the dashboard: R2 > Create bucket (no public access, no custom
domain, no lifecycle rule), then the bucket's Settings > Bucket lock rules

> Add rule: name `keep-forever`, no prefix, retention **Indefinite**. A lock
> can't be undone for what it already holds, which is the point.

The deploy reaches the bucket with its environment's R2 key pair, and reads
its lock rules from Cloudflare's API with its `CLOUDFLARE_API_TOKEN`
([Workflow settings](#workflow-settings)).

Then, once the buckets exist:

1. Actions > Run a data script > `archive-legal`, `dev`, from this branch
   or `dev`, with no options: a dry run. Read its report
   (`npx wrangler r2 object get levuche-files-dev/<name> --remote --pipe`, with
   the name the log gives).
2. The same with `--write`. Run it again: everything is `kept`.
3. After the release into `main`: the same on `production`, from `main`.
4. Read `missing` in production's report. Each entry is a text someone
   agreed to, or a version levuche.com listed, that was found nowhere:
   Buildbase keeps no earlier version of a doc. The Seller terms 1.1 and
   "Buying from a creator" 1.1 are known to be among them (`LOST_TEXTS`). If
   you have the exact Markdown of one, it can still be kept: the script
   takes a text only when its own hash is the one recorded.

## Keep the dev app private

`app-dev.levuche.com` and the preview links are for the team. Put them behind
Cloudflare Access (Zero Trust > Access > Applications), as for the website's
dev site. For the smoke test and preview tests to see past it, add an Access
service token as the repository secrets `CF_ACCESS_CLIENT_ID` and
`CF_ACCESS_CLIENT_SECRET`; without them the checks only confirm that Access
asks for sign-in.

## Creator sites on levuche.page

The sites Worker (`sites/`, [SITES.md](SITES.md)) deploys with the app:
`levuche-sites-dev` on `sites-dev.levuche.com` from `dev`, and
`levuche-sites` on the routes `*.levuche.page/*` and `levuche.page/*` from
`main`. Before live sites answer in production:

1. The `levuche.page` zone is in the Levuche Cloudflare account. Add a
   proxied wildcard record, `*` AAAA `100::`, so every handle reaches the
   Worker, and a proxied record for the bare domain, `@` AAAA `100::`, so
   `levuche.page` itself reaches it and shows the Levuche intro (without
   it the bare domain doesn't load at all). Universal SSL covers both, and
   `play.levuche.page`, where lessons' videos play
   ([COURSES.md](COURSES.md#the-player)): it needs no record of its own.
2. Production's API token also covers the `levuche.page` zone
   ([Workflow settings](#workflow-settings)).
3. For profile photos in sharing pictures (#7), turn on Images >
   Transformations for the `levuche.page` zone (and the `levuche.com` zone
   for `sites-dev`), allowing the app's address as a source. Uploaded
   photos are WebP, which the picture drawer can't read, so the Worker
   asks Cloudflare for a JPEG. Without it, sharing pictures show the
   creator's initials instead of their photo; nothing else breaks. The
   Images free allowance covers a few thousand pictures a month; past
   that it's billed, so this is the owner's call.
4. Leave Web Analytics off for `levuche.page` (Analytics & Logs > Web
   Analytics: no site for the zone, or its automatic setup disabled).
   Creator pages run no scripts, so the beacon it adds would only be
   blocked. The Worker sends `no-transform`, which stops it being added
   anyway, so this keeps the dashboard honest rather than fixing pages.
5. **Analytics Engine** (#167, #245). The sites Worker writes each page view
   and click to an Analytics Engine dataset: `levuche_page_stats` from
   `main` and `levuche_page_stats_dev` from `dev` (`PAGE_STATS` in
   `sites/wrangler.jsonc`, [SITES.md](SITES.md)). Turn Analytics Engine on
   once for the account (Workers & Pages > Analytics Engine); the datasets
   are made on the first write. Until it's on, Cloudflare refuses the sites
   Worker's deploy with error 10089 and the Worker keeps its last version.
   It is on in the Levuche account.

## Bots and floods

The free Cloudflare settings that keep bots and floods off `levuche.page`
and `levuche.com` (AI crawler policies, one rate limiting rule a zone, why
Bot Fight Mode stays off on `levuche.com`), the check to run after changing
them, and what to do when one page is attacked are in [BOTS.md](BOTS.md).
The owner sets them in the dashboard; no deploy does.

## Own domains (Cloudflare for SaaS)

Creators' own domains (#31, #592) reach the sites Worker as Cloudflare for
SaaS custom hostnames on the levuche.page zone. Once, in production:

1. Cloudflare dashboard, zone levuche.page: **SSL/TLS > Custom Hostnames >
   Enable Cloudflare for SaaS** (100 hostnames are included; more cost a
   little each a month).
2. **DNS**: add `domains` AAAA `100::`, proxied. Back in Custom Hostnames,
   set `domains.levuche.page` as the **Fallback Origin**.
3. The `*/*` route in `sites/wrangler.jsonc` sends the hostnames to the
   Worker on its next deploy.
4. **API token** (My Profile > API Tokens > Create): Zone > SSL and
   Certificates > Edit, for levuche.page only. Save it, and the zone's id,
   as the app Worker's secrets `CLOUDFLARE_SAAS_TOKEN` and
   `CLOUDFLARE_SAAS_ZONE_ID` (`npx wrangler secret put ...`). Without them
   the Domain page says own domains aren't open.
5. **Buildbase**, Billing > Add-ons, dev then production: a Time-boxed
   add-on, 365 days, bought by a workspace, granting the feature `domain`,
   at most 2 held, with its yearly price. Publish it.

6. **Reminder emails** (#590): Buildbase, Emails > Templates, dev then
   production, has "Own domain: year ends soon" and "Own domain: year
   ended". Set their ids as the sites Worker's secrets (the ids differ
   between dev and production), beside its `BUILDBASE_API_TOKEN`
   ([the Buildbase API key](#the-buildbase-api-key-one-per-environment)):

   ```sh
   cd sites
   npx wrangler secret put DOMAIN_SOON_TEMPLATE_ID --env dev
   npx wrangler secret put DOMAIN_ENDED_TEMPLATE_ID --env dev
   npx wrangler secret put DOMAIN_SOON_TEMPLATE_ID
   npx wrangler secret put DOMAIN_ENDED_TEMPLATE_ID
   ```

   The nightly log line "Own-domain reminders" says `off: no-key` or
   `no-template` while one is missing. The sites Worker also needs
   `BUILDBASE_ORG_ID` (and `BUILDBASE_ENVIRONMENT` on dev) to name the
   price; without them the email says "the price shown in Levuche".

Check: add a test domain on a paid page, set its two records, and see the
three checks turn Done, then the domain show the page.

## Security headers

`next.config.ts` sends a Content-Security-Policy with every response,
allowing only the app's own origin, the Buildbase API, Stripe's card fields
(Buildbase's billing screens), the players a creator can press play on in
the editor (`EDITOR_PLAYER_ORIGINS` in `src/lib/editor-players.ts`: YouTube's
privacy-mode player, Spotify, Vimeo, Twitch and the rest; the app still
allows no `<object>`), Cloudflare
Web Analytics (the beacon Cloudflare adds to the page) and the hosts of the
tags attached in Buildbase's Tracking & tags (GA4, Tag Manager, Google Ads
and the other providers the SDK supports). It is
enforced only on app.levuche.com; app-dev, previews and `npm run dev` send
it as report-only. Browsers report what it blocks, or would block, to
`/api/csp-report`, which writes one `csp-violation` line per report to the
Worker's logs (Workers > levuche-app or levuche-app-dev > Observability),
keeping only the directive, the blocked origin and the page's path. Before
a release, open app-dev with the browser console open and sign in, open the
account and team screens and sign out: nothing should be reported. A host
that shows up there goes into the policy.

## Runtime secrets

### The Buildbase API key: one per environment

Everything Levuche's servers ask Buildbase with an org API key uses one
key per Buildbase environment, always under the name `BUILDBASE_API_TOKEN`:
one key made in the **development** environment
(`<orgId>-<environment key>:<secret>`) and one in **production**
(`<orgId>:<secret>`). There are no other Buildbase keys for content,
selling, docs or showcases. Set the environment's key in each place:

| Where                                       | Dev key                           | Production key                 |
| ------------------------------------------- | --------------------------------- | ------------------------------ |
| App Worker (`wrangler secret put`)          | `levuche-app-dev` (`--env dev`)   | `levuche-app`                  |
| Sites Worker (in `sites/`)                  | `levuche-sites-dev` (`--env dev`) | `levuche-sites`                |
| Website Worker (Levuche/website)            | `levuche-com-dev` (`--env dev`)   | `levuche-com`                  |
| This repo's GitHub, environment secret      | environment `development`         | environment `production`       |
| Levuche/website's GitHub, repository secret | not needed                        | repository secret (Docs check) |

GitHub workflows can't read Worker secrets, so the same key is saved
again as the secret `BUILDBASE_API_TOKEN` of the GitHub **environment**
(Settings > Environments > development or production > Environment
secrets), never as a repository secret. Levuche/website needs only
production's, for its daily Docs check, as the repository secret
`BUILDBASE_API_TOKEN`.

```sh
npx wrangler secret put BUILDBASE_API_TOKEN --env dev
npx wrangler secret put BUILDBASE_API_TOKEN
cd sites
npx wrangler secret put BUILDBASE_API_TOKEN --env dev
npx wrangler secret put BUILDBASE_API_TOKEN
```

Keep the two Workers of one environment on the same key. The keys creators
paste for their email tools are sealed with it ([SITES.md](SITES.md#email-tools)),
so a new Buildbase key asks every one of them to connect again, and emails them
so. A database copied to the other environment can't open them.

The key's API role needs everything below; an `admin` role covers it all.
API roles are per environment, so give the dev key's role the same.

- **Emails** (report alerts, billing, team, form answers, own-domain
  reminders): create `emails_api_sends`, read `workspaces` and `users`.
- **Selling**: create `marketplace_orders` (guest checkout, #350) and read
  them (a creator's bookings in their own calendar, #372; emails to buyers,
  #279), update them and read `marketplace_affiliate_programs` (a buyer's
  account, #381), read and update `marketplace_order_links` (the order
  page, so each visitor is counted by themselves; without it the page works
  as before), admin
  rights on marketplace sellers (the staff pause), `docs:read` (Seller
  terms), and a session from `token.exchange`.
- **Help guides** (#469): create, read and update `docs`, `docs_folders`,
  `docs_tags` and `assets`.
- **Showcase stories**: read `collections`; read, create, update and delete
  collection records; create and read `assets`.
- **Website content** (levuche.com): read content entries, collections and
  docs.

The sign-in client's secret, from the Buildbase console, is set on each
Worker, never in the repo or GitHub ([AUTH.md](AUTH.md)):

```sh
npx wrangler secret put BUILDBASE_CLIENT_SECRET --env dev
npx wrangler secret put BUILDBASE_CLIENT_SECRET
```

AI agents at `/mcp` ([AGENTS.md](AGENTS.md)) need two more on each
Worker, also never in the repo: the Levuche agent client's secret from the
Buildbase console, and a new random value that signs agents' tokens (make
it with `openssl rand -hex 32`, a different one per Worker; changing it
signs every agent out). Until both are set, `/mcp` answers 503.

```sh
npx wrangler secret put BUILDBASE_AGENT_CLIENT_SECRET --env dev
npx wrangler secret put SYSTEM_SECRET --env dev
npx wrangler secret put BUILDBASE_AGENT_CLIENT_SECRET
npx wrangler secret put SYSTEM_SECRET
```

The Levuche team's Buildbase user ids, separated by commas, open the
reports and pauses screen at `/staff` ([SITES.md](SITES.md)). Kept out of
the repo:

```sh
npx wrangler secret put STAFF_USER_IDS --env dev
npx wrangler secret put STAFF_USER_IDS
```

Or by email domain: anyone signed in with a **verified** address at one of
these domains is on the team too (comma-separated, `levuche.com,buildbase.app`).
Only the exact domain counts (not `sub.levuche.com`), an unverified or guest
address never does, and a console owner signed in as someone else never
becomes staff that way (`src/lib/staff.ts`). Anyone who can get an address
at those domains gets the staff screens, so list only domains whose
addresses you hand out yourself:

```sh
npx wrangler secret put STAFF_EMAIL_DOMAINS --env dev
npx wrangler secret put STAFF_EMAIL_DOMAINS
```

Showcase publishers write levuche.com's showcase stories through the
agent tools (docs/AGENTS.md), with the Worker's `BUILDBASE_API_TOKEN`
([the Buildbase API key](#the-buildbase-api-key-one-per-environment));
without it the tools answer that showcase stories aren't set up. One
setting, kept out of the repo:

1. `SHOWCASE_PUBLISHERS` (optional): leave it unset and everyone on the
   team (`STAFF_USER_IDS` and `STAFF_EMAIL_DOMAINS`) may. Set it to narrow
   that down, separated by commas. Each entry is a
   Buildbase user id, an email (`sam@levuche.com`) or every address at a
   domain (`*@levuche.com`). Emails count only when verified, and only the
   exact domain (not `sub.levuche.com`). Each person must be on the team
   (`STAFF_USER_IDS` or a staff email domain) as well. The same people may
   override a showcase removal that may be the creator's (`isStaffAdmin`,
   owner, 9 Dec 2026).

```sh
npx wrangler secret put SHOWCASE_PUBLISHERS --env dev
npx wrangler secret put SHOWCASE_PUBLISHERS
```

GitHub profile, Repository, Repositories and Contributions sections (#1014,
#253) read GitHub's public API from the app Worker, and the sites Worker
reads the last three again for live pages. **Contributions needs the key**:
GitHub gives a year of contributions only to an app that has one. Without a key, GitHub allows 60 reads an hour per address, and a
Worker shares its addresses with others, so reads soon come back refused
("GitHub is limiting how often profiles are read"). A key raises that to
5,000 an hour. Make a **fine-grained personal access token** on a GitHub
account that belongs to Levuche (Settings > Developer settings >
Fine-grained tokens), with **Public repositories** read-only access and no
other permission, and set it as the secret `GITHUB_TOKEN` on both Workers.
It's sent only to `api.github.com`. Unset, everything but Contributions is
still read without one. The Worker's logs say why a read failed
(`GitHub profile not read: 403, without GITHUB_TOKEN`).

```sh
npx wrangler secret put GITHUB_TOKEN --env dev
npx wrangler secret put GITHUB_TOKEN
# The same token on the sites Worker, to keep live pages up to date
cd sites
npx wrangler secret put GITHUB_TOKEN --env dev
npx wrangler secret put GITHUB_TOKEN
```

Live status sections (#253) ask Twitch's API whether a channel is live, and
Twitch answers only a registered app. Until both Workers have its key the
section isn't offered to anyone (`src/lib/section-keys.ts`). On a Twitch
account that belongs to Levuche, with two-factor sign-in on, register an app
at [dev.twitch.tv/console/apps](https://dev.twitch.tv/console/apps): any
name without "Twitch" in it, OAuth redirect URL `https://levuche.com`
(nobody signs in with it), client type **Confidential**. Set its client ID
and a new secret on both Workers, the sites Worker first, so no page is ever
offered a section that wouldn't be kept up to date. It's free. The secret is
sent only to `id.twitch.tv`.

```sh
cd sites
npx wrangler secret put TWITCH_CLIENT_ID --env dev
npx wrangler secret put TWITCH_CLIENT_SECRET --env dev
npx wrangler secret put TWITCH_CLIENT_ID
npx wrangler secret put TWITCH_CLIENT_SECRET
cd ..
npx wrangler secret put TWITCH_CLIENT_ID --env dev
npx wrangler secret put TWITCH_CLIENT_SECRET --env dev
npx wrangler secret put TWITCH_CLIENT_ID
npx wrangler secret put TWITCH_CLIENT_SECRET
```

The team's Slack channel gets a post each time a lead's status changes
(by hand, by an agent, or by Levuche itself: page linked, claimed, expired),
with the lead's name, both statuses, who moved it and its reason, linked to
the lead (`src/lib/team-slack.ts`). One setting, kept out of the repo: a
Slack **incoming webhook** for that channel (in Slack: your app, Incoming
Webhooks, Add New Webhook, pick the channel; the URL is a secret, anyone
with it can post there). Unset, nothing is posted. Set it on dev too only
if you want test moves in a channel (a second webhook for a test channel
keeps them apart):

```sh
npx wrangler secret put TEAM_SLACK_WEBHOOK_URL
npx wrangler secret put TEAM_SLACK_WEBHOOK_URL --env dev
```

Only a whole `https://hooks.slack.com/services/…` URL is called. A post
that fails is logged and dropped; the lead still moves.

Server screenshots for `make_showcase_story` (app#743) are **switched off**
until both of these are set, because Cloudflare's browser service (Browser
Run, formerly Browser Rendering) may cost money: each story takes three
pictures, one short browser visit each (see Cloudflare's Browser Run
pricing for the free allowance and the rate past it). Without them the tool
saves nothing and answers the filled fields, and the publisher uploads
pictures with `upload_showcase_picture` as before.

1. `SCREENSHOTS_ACCOUNT_ID`: the Cloudflare account the browser runs in
   (not secret, but kept beside the token).
2. `SCREENSHOTS_API_TOKEN`: a Cloudflare API token with only **Account >
   Browser Rendering > Edit** on that account, and nothing else.

```sh
npx wrangler secret put SCREENSHOTS_ACCOUNT_ID --env dev
npx wrangler secret put SCREENSHOTS_API_TOKEN --env dev
npx wrangler secret put SCREENSHOTS_ACCOUNT_ID
npx wrangler secret put SCREENSHOTS_API_TOKEN
```

Delete either secret (`npx wrangler secret delete ...`) to switch them off
again.

To email the team when a page is reported (one email per site a day,
`src/lib/report-alert.ts`), check the organization has a working email
sender and set the team's inbox beside `BUILDBASE_API_TOKEN`. With either
unset, no email is sent and reports still reach `/staff`:

```sh
npx wrangler secret put REPORT_ALERT_TO --env dev
npx wrangler secret put REPORT_ALERT_TO
```

The same key also emails a creator when the billing webhook takes their
live page offline (#282, `src/lib/billing-email.ts`,
[SITES.md](SITES.md#billing-events)). For that, its API role also needs
**read** on `workspaces` (the address is the page owner's, read with
`GET /api/workspaces/{id}`); without it the page still goes offline and
Home still says why, and the log shows `billing-email-failed lookup 401`.
With no `BUILDBASE_API_TOKEN` at all, no creator email goes either.
`REPORT_ALERT_TO` isn't needed for it.

When a creator cancels something they bought from Levuche within 14 days
([SITES.md](SITES.md#cancelling-within-14-days)), the same key sends the
confirmation, and `REPORT_ALERT_TO` gets an email with what to pay back and
by when. Without `REPORT_ALERT_TO` nobody on the team is told by email:
look at **Money to pay back** on `/staff`.

Billing events (#282, [SITES.md](SITES.md#billing-events)): a page whose
payment is refunded, disputed or ended goes offline only once Buildbase
sends its events to the app. Development first, then production, by the
owner (the agent connector never changes webhooks):

1. In the Buildbase console, in the **development** environment, add a
   webhook endpoint at `https://app-dev.levuche.com/api/webhooks/buildbase`
   subscribed to `addon.revoked`, `addon.expired`, `payment.refunded`,
   `user.deleted` and `workspace.deleted` (the last two free the pages an
   idle guest leaves behind, #1113), and the selling events `order.paid`,
   `order.refunded`, `order.disputed`, `order.fulfilled`, `payout.failed`,
   `payout.paid`, `seller.status_changed` and `buyer.erased` (#351, #1572,
   [SELLING.md](SELLING.md#setup-owner)),
   and copy its signing secret (shown once).
2. Set it on the dev Worker, never in the repo:

   ```sh
   npx wrangler secret put BUILDBASE_WEBHOOK_SECRET --env dev
   ```

3. app-dev is behind Cloudflare Access, which would answer Buildbase with
   its sign-in page. Add an Access application (or a Bypass policy) for the
   path `app-dev.levuche.com/api/webhooks/buildbase` only; the signature
   is what protects it.
4. Check it: refund a dev page's payment in test mode (Stripe test card,
   no money moves). The dev page goes offline, Home says why, and `/staff`
   lists the event under "Billing events". The endpoint's delivery log in
   the console shows 200. With `BUILDBASE_API_TOKEN` set and its role
   reading `workspaces` (above), the page's owner gets "Your page … is
   offline", and so does each admin once the role also reads `users`
   (#443; without it only the owner, whose address comes with `createdBy`). The console's email log shows it; the Worker log shows
   `Billing email to the creator` with `result: "sent"`.
5. Repeat 1 and 2 in **production** with
   `https://app.levuche.com/api/webhooks/buildbase` and
   `npx wrangler secret put BUILDBASE_WEBHOOK_SECRET`.

Until the secret is set, the endpoint answers 503 and reads nothing.

Form answers (C7) are emailed to a page's owner and admins by the sites
Worker, and `/buy` starts guest checkouts on Buildbase's server route (#350,
[SITES.md](SITES.md#buying)), both with the sites Worker's own copy of the
environment's `BUILDBASE_API_TOKEN`. If its role can't read `users`, the
members come back with no emails, and no answer is emailed, with no error
in the log. Left unset, answers are still kept, shown under **Answers** and
posted to each form's webhook, but not emailed, and nothing can be bought.
The Worker's `FORM_LIMITER` binding is in `sites/wrangler.jsonc`.

Selling (#186) is off on a deploy unless its `SELLING` variable is `on`
(a plain variable, not a secret), on the app Worker and the sites Worker.
Set it in each Worker's dashboard (Settings > Variables and Secrets): both
`wrangler.jsonc` files have `"keep_vars": true`, so a deploy keeps it
(before #772 the sites Worker's deploy removed it). On dev, the
Buildbase key is the one made inside the development environment and
should read `<orgId>-<environment key>:<secret>`; a production key there
sends buyers to production. Even then no page sells until staff turn the
kill switch on at `/staff`; every page may sell unless staff turned
selling off for it there (the pilot ended with migration 0050). For
the staff pause to pause a page's seller in Buildbase too, the API role of
`BUILDBASE_API_TOKEN` also needs **read** and **create** on
`marketplace_sellers`, and that environment's Buildbase the route
`POST /api/v1/server/commerce/sellers/{id}/pause`; without either the pause still works on levuche.page and `/staff` says the
seller was not paused.

`WIND_DOWN` (a plain variable on the app) keeps a page that sold from being
deleted: Settings and an agent's `delete_site` say why instead, and any other
page that can sell has its open checkouts ended by Buildbase first. Set it to
`on` together with Buildbase's setting of that name for the same
environment, dev first, once `sites.seller_ref` and `sites.first_order_at`
are filled for the pages that sold before: run the data script
`fill-sellers` with `--write` ([DATABASE.md](DATABASE.md), Scripts on a
database). Off unless set; then a page is
deleted as before.

`TEAM_NOTICES` (a plain variable on the app) tells a page's team when a
teammate publishes it, puts an earlier version back, takes it offline or
back, changes its address, connects its own domain, or deletes it or brings
it back ([ROLES.md](ROLES.md), Notices). Buildbase sends each one, so its
console for the same environment has to have them first, under Notifications >
Custom, with these exact names: `page_published`, `page_version_live`,
`page_offline`, `page_online`, `page_address_changed`, `page_domain_ready`,
`page_deleted`, `page_restored`. Then set it to `on`, dev first. Off unless
set; then nobody is told, as before. The log line `Team notice` says what
came of each one; `NOTIFICATION_EVENT_NOT_SET_UP` there means the console
lacks that name. Events to other apps need no switch.

`TEAM_SUMMARIES` (a plain variable) sends a page's team a daily email of what
teammates changed and a weekly and monthly one of its visits
([SITES.md](SITES.md), Summaries). Set it to `on` on both Workers, dev first:
the sites Worker sends them, and the app has the setting to turn them off, so
never set the sites Worker's alone. The sites Worker needs
`BUILDBASE_API_TOKEN`, as for form answers. Off, nothing is sent.

`DISCOUNT_CODES` (a plain variable, #263) switches on creators' discount
codes: set it to `on` on both Workers, dev first. Buildbase needs no setting
of its own: sellers' coupons come with selling, and the org key the sites
Worker holds already checks one. Off, the screen isn't in the menu, and a
buy page asks for no code and sends none, whatever its address says.

`MEMBERSHIPS` (a plain variable, #346) offers creators and their agents the
Membership section: set it to `on` on the app Worker once Buildbase has the
membership type in that environment, dev first. Off, nobody is offered one,
and a page that has one keeps it.

`MEMBERSHIP_EXTRAS` (a plain variable, #346) turns on two things for
memberships: no second free trial (`skipTrial` on Buildbase's guest checkout)
and notices about a payment that reach a member who unsubscribed from news
(`mandatory` on its email send). Set it to `on` on both Workers once Buildbase
takes both in that environment, dev first: before that, Buildbase refuses an
order or an email that carries them. Off, someone who had a free trial gets
another, and an unsubscribed member gets no notice.

Memberships go live in this order. Buildbase has the type, the six
`item_subscription.*` events and `itemSubscriptionDunningEmails` first; none
of them shows anything by itself.

1. Release the version of the app with the Seller terms row for the
   **Memberships** section (1.5). Its deploy needs both texts in the website's
   `content/legal-drafts/` on its `dev` or `main`.
2. Right after it, publish `legal/seller-terms` and
   `legal/buying-from-a-creator`. Until then nobody can agree to the Seller
   terms.
3. Publish the cookie policy that names the buyer's sign-in cookie, and the
   privacy policy with the lines about members.
4. `MEMBERSHIP_EXTRAS` on both Workers, then `BUYER_ACCESS_SECRET` and
   `BUYER_ACCOUNTS` on the sites Worker. Without the sign-in nobody can join,
   since nobody could cancel.
5. `MEMBERSHIPS` on the app Worker, last.

`COURSES` (a plain variable) offers creators the courses they write in Levuche
([COURSES.md](COURSES.md)). Leave it off: creators could write a course, but
there is no page for learners yet. Off, no course is offered or sold, and
people who have one keep it. Files need two things set up first:
[Videos in courses](#videos-in-courses) and
[Checking files in courses](#checking-files-in-courses). Set the switch for
the build as well as on the Worker: the guide "Making a course" is in Help and
in the public docs only when the app was built with it on. Before it goes on, `COURSE_SECRET_1` must be a secret on
both Workers, with the same value: 32 characters or more, made for this and
used for nothing else (`openssl rand -hex 32`). It hashes learners' emails,
seals the names on certificates and the passes of the lesson player: without
it on the sites Worker no lesson's video plays. To change it, add `COURSE_SECRET_2` beside it
and keep the first one: what it made can only be read with it. Losing it means
nobody is known by their email any more, and no name on a certificate can be
read, so keep a copy with the team's other secrets.

`OWNER_AFFILIATES` (a plain variable, app#1018) switches on page owners' own
affiliate programs: set it to `on` on both Workers, dev first. On the sites
Worker, a `?ref=` code on a creator's page then rides to the buy page and
the checkout (app#1024). Leave it off until Buildbase's sellers' programs
are on for the same environment, with their limits set (app#1021). The
program form offers only what those limits allow, so change `LIMITS` in
`src/lib/selling/owner-program-form.ts` with them. Fans are
paid by PayPal alone (the owner's choice, 2026-12-24), so the limits must
allow `paypal`, or each save is refused, and Buildbase must hold the app's
PayPal details, or what fans earned waits. Both
agreements must be published first, or nothing opens even when it's on: the
Seller terms version with the section on it (`affiliates: true` in
`SELLER_TERMS_VERSIONS`), and the fans' terms, Buildbase Docs
`legal/page-affiliate-terms`, with a row in `FAN_TERMS_VERSIONS`
(`src/lib/selling/affiliate-terms.ts`). A `FAN_TERMS_VERSIONS` setting is
read by test builds only; leave it unset on a deploy. The sites Worker shows
those terms at `/affiliates/terms`, so its key's API role needs `docs:read`
too. To see the public program page on dev before the terms exist, set
`SELLING_SKIP_AGREEMENTS` to `on` and `BUILDBASE_ENVIRONMENT` to the dev
environment's key on the dev sites Worker; production never sets either.

Buyers sign in on creators' pages (#381, [SITES.md](SITES.md#a-buyers-account-381))
where the sites Worker has both `BUYER_ACCOUNTS` (a plain variable) set to
`on` and the secret `BUYER_ACCESS_SECRET`, 32 characters or more, made for
this Worker alone (`openssl rand -hex 32`); without either, `/access` and
`/account` aren't there. Dev first, and only once Buildbase has
`GET /api/v1/server/commerce/buyers/orders` there, and takes `category` on
`POST /api/v1/server/emails/send` (without it, every sign-in email is
refused). That Worker's key then
needs **read and update** on `marketplace_orders` (each order comes with the
token that opens it, which can also cancel its booking) and **read** on
`marketplace_affiliate_programs` where `OWNER_AFFILIATES` is on. A new
`BUYER_ACCESS_SECRET` signs every buyer out and ends the links already sent.

`STRIPE_FEE_ESTIMATE` (a plain variable, #198) is Stripe's processing fee
estimate the app takes off each sale when it shows a creator "You get
about": JSON `{"percentBps":…,"fixedMinor":…,"currency":"usd"}`. Optional:
unset, every screen uses `STRIPE_ESTIMATE_DEFAULT` in
`src/lib/selling/fees.ts` (Stripe's US card rate), which production does.
Levuche's own fee is never set here: it comes from Buildbase's fee rule at
runtime. `SELLER_TERMS_VERSIONS` is
read only by test builds (`e2e/e2e.env`); leave it unset on a deploy.

Start selling (#187) shows the Seller terms from Buildbase Docs,
`legal/seller-terms`, the same doc levuche.com shows, read with
`BUILDBASE_API_TOKEN`: its API role also needs `docs:read`. The doc's front
matter `version` must be the version in effect in `SELLER_TERMS_VERSIONS`
(`src/lib/selling/decisions.ts`), with that version's text hash; until they
match, nobody can agree and no page can start selling, and if a known
version's text changed, the team is told at `REPORT_ALERT_TO`.
`SELLING_FEE_EXAMPLE` (a plain variable) is the made-up sale whose fee split
Start selling shows beside the terms: JSON `{"amountMinor":…,"currency":"usd"}`.
Optional: unset, it's `EXAMPLE_SALE_DEFAULT` in
`src/lib/selling/fee-example.ts` ($10).

levuche.com/fees draws its worked examples from the app's
`/api/selling/fee-schedule` (#250). Its example prices and Stripe's estimate
are kept in code (`src/lib/selling/fee-schedule.ts` for $5 to $100, and
`STRIPE_ESTIMATE_DEFAULT` in `fees.ts` for Stripe's US card rate), since
they rarely change; `STRIPE_FEE_ESTIMATE` on the app
Worker, which other screens read too, replaces the estimate. The fee itself
is Buildbase's fee rule, which the route
reads from the server API (`GET /api/v1/server/commerce/settings`) with
`BUILDBASE_API_TOKEN`: its API role also needs `marketplace_settings:read`.
Both this and the staff pause work with the app-server key the Workers
already have; `/api/marketplace` refuses it. Without the right, or with a cap
on the fee in that currency (the website's table has no cap), the route
answers 503 and the fees page says the examples can't be shown.

`SELLING_SKIP_AGREEMENTS` (a Worker secret, like `SELLING`) is for the dev
app only: set to `on`, a page there counts as agreed to the Seller terms and
as having its terms, refund and privacy policies, so a test page can sell
without them. It is ignored in any build for production's Buildbase
environment (`NEXT_PUBLIC_BUILDBASE_ENVIRONMENT` empty) or at production's
address (`NEXT_PUBLIC_APP_URL`), both inlined at build
(`agreementsSkipped`, `src/lib/selling/switches.ts`). Never set it on
production; Stripe onboarding, the section's product and Put on sale are
still needed, and so is the Shipping and returns policy for something
shipped, which its buy page won't sell without.

### Emails to buyers (#279)

Off until the owner turns it on, on dev first. How it works:
[SELLING.md](SELLING.md#emails-to-buyers-279).

1. In Buildbase's console, have a working sender on a verified domain, and
   give the API key's role **read** on `marketplace_orders` (it already
   creates `emails_api_sends`). Without the read, each run logs
   `buyer-emails-ended orders-401` and nothing goes. The server has to know
   `fromName` and `replyTo` on `POST /api/v1/server/emails/send`: an older
   one refuses the email with a 400.
2. Set the plain variable `BUYER_EMAILS` to `on` on both Workers, the app
   and the sites one, in the dashboard. On the app alone creators could
   queue emails nobody sends; on the sites Worker alone buyers are asked and
   nobody can write to them.
3. Optional: `BUYER_EMAILS_PER_DAY` on the sites Worker (1000 unless set).
   Keep it under Buildbase's own daily limit for the plan, which receipts
   and sign-in emails may need too.

4. Then the seller's name on order emails: set the plain variable
   `MAIL_FROM_SELLER` to `on` on the sites Worker. **Leave it unset until that
   environment's Buildbase takes `mailFrom` on
   `POST /api/v1/server/commerce/guest/items/{id}/checkout` and
   `unsubscribeUrl` on `POST /api/v1/server/emails/send`:** an older one
   refuses the checkout with a 400, and nobody could buy.

The same switch asks newsletter sign-ups to confirm and offers buyers one
reminder of an unpaid checkout. For the reminder the API key's role also needs
**update** on `marketplace_orders`, which Buildbase asks of
`GET /api/v1/server/commerce/buyers/orders`: without it each run with one due
logs `checkout-reminders-ended buyer-orders-401` (or `403`) and no reminder
goes, while news still does.

The dev app is behind Cloudflare Access, so a stop or confirm link from a dev
email opens only for the team: on dev, email only the team's own addresses. In
production `/stop-emails/*` and `/confirm-news/*` must stay open to everyone.

## Prices in another currency

Levuche's own prices show in the visitor's currency, by the country
Cloudflare names (`src/lib/place-currency.ts` holds the countries;
levuche.com keeps the same table). A currency is used only when **every**
add-on has a price in it. Until then, and in every other country, people see
and pay US dollars. A page keeps the currency of its first payment.

To add one, on development first and then on production:

1. Have the code that names a currency live there. Buildbase answers a call
   that names none in the org's first currency by letter, so older code would
   ask everyone for rupees once they are on sale.
2. In Buildbase, Settings > General > Billing currencies, tick it. **It can't
   be unticked.** From then on an add-on on sale can't be edited until it has
   a price in it.
3. Give every add-on on sale a price in it, keeping its dollar price.
4. A country that isn't in the table needs a line in both repos. A currency
   Buildbase doesn't offer yet (dirhams) has to be added there first.

On the test site, the cookie `lv-test-country` stands in for the country
(`IN`). Production never reads it.

## Several pages on one site

Off until the owner turns it on, on dev first (#22). Set the plain variable
`SITE_PAGES` to `on` on the app's Worker, in the dashboard. It only lets
people add and copy pages; a site that has several already serves and edits
them either way.

Going live with several takes the Buildbase feature `pages`, checked on
every publish. In this order, dev then production:

1. Deploy an app that knows the feature (`PAGES_FEATURE` in
   `src/lib/billing.ts`). An older one takes any add-on that grants `site`
   for one page's, so it could sell several pages from the one-page button,
   or name their price on the intro.
2. **Buildbase**, Billing > Add-ons: a lifetime add-on, bought once by a
   workspace, granting **both** `site` and `pages`, at the price for several
   pages. A site not bought yet gets both with it. One bought with a single
   page gets the same add-on at the same price, unless there's another that
   grants `pages` alone, which is offered first.
3. Set `SITE_PAGES` to `on`.

The one-page add-on stays as it is, granting `site` alone.

What a refund leaves (`mustBuyFor` in `src/lib/billing.ts`; every order is
tested in `e2e/pages-cases.spec.ts`):

- The add-on with both: the site goes offline. Buying one page again doesn't
  bring back a version with several: they publish Home alone, or buy more.
- The add-on with `pages` alone: what's live stays. The next publish with
  several pages, an older version with several, and putting such a version
  back online ask for it again.
- The one-page add-on, with `pages` kept: the site goes offline, and one
  page's price brings all of it back.

## Help guides on levuche.com

After each deploy, the deploy workflow copies `docs/help/*.md` into
Buildbase Docs, folder `guides`, so levuche.com/docs/guides shows the same
words as the app's Help screen (#469, `scripts/sync-help-docs.mjs`). Dev
writes the Buildbase dev environment, `main` writes production. It only
changes docs tagged `synced`, never deletes, and leaves out the AI agents
guide where agents are off.

It finds its own docs by asking Buildbase for the docs that carry the
`synced` tag: a doc read by itself comes back without that tag, as it
isn't public. If the job's log says "skip ...: it isn't tagged synced, so
it was written by hand" for a guide the copy made, that lookup is where to
look.

To turn it on (the owner):

1. Save each environment's `BUILDBASE_API_TOKEN` as a secret of this
   repository's GitHub environment of the same name: `development` for the
   dev key, `production` for production's
   ([the Buildbase API key](#the-buildbase-api-key-one-per-environment)).
2. Read the job's dry run after the next deploy (**Copy the help guides to
   the dev docs**): it lists each doc it would create or update.
3. Set the repository variable `HELP_DOCS_SYNC` to `write` (dev) or
   `PRODUCTION_HELP_DOCS_SYNC` to `write` (production) and deploy again.

Without a secret the job only lists the docs; without `write` it runs
`--dry-run`. To see it locally: `node scripts/sync-help-docs.mjs --dry-run`
(add `BUILDBASE_API_TOKEN` to compare with what's there).

## Checks after each deploy, and every night

Each deploy, after its health check, checks what it just put live in a real
browser (Chromium, desktop and phone sizes). The checks are in
`e2e/deployed/` and only read: they never sign in, save, publish or pay.

- The app: the sign-in page loads with no script or security-header (CSP)
  error, passes the accessibility check and keeps its layout; a page that
  needs signing in answers 401, and an unknown page 404.
- The sites Worker: `/_health` says whether selling is set up (yes or no for
  each setting, never a value), and if selling is on, every setting it needs
  is there; the intro page and a free address's page load.
- A live test page, when one is set: it loads with no error, and if it sells,
  its buy page opens with a price and an enabled **Continue to payment**,
  which the check never presses.

A failed check fails the deploy job, but what was deployed stays live: look
at the run's report (artifact `after-deploy-dev` or
`after-deploy-production`, with screenshots, video and a trace) and fix
forward or roll back.

The same checks run every night at 02:30 UTC against dev and production
(**Actions** > **Nightly checks**, or **Run workflow** to run them now). A
failure opens an issue labelled `nightly check`, or adds a comment to the one
already open, with a link to the run.

A scheduled run always starts from the default branch, `dev`, and the
`production` environment only allows `main`. So the run from `dev` checks
dev and then starts **Nightly checks** again on `main`, which checks
production; the two runs show side by side in **Actions**. **Run workflow**
from `dev` does both, and from `main` checks production only. Any other
workflow that needs the `production` environment on a schedule must do the
same.

**Settings for the owner,** in **Settings** > **Secrets and variables** >
**Actions** > **Variables** (repository variables, not secret):

- `E2E_LIVE_PAGE_DEV`: the address of a published test page on dev, such as
  `https://sites-dev.levuche.com/<handle>`.
- `E2E_LIVE_PAGE_PRODUCTION`: a published page on levuche.page that should
  always work, best one that sells.

With neither set, the live-page check is skipped and the rest still runs.
The dev checks use the `CF_ACCESS_CLIENT_ID` and `CF_ACCESS_CLIENT_SECRET`
secrets of the `development` environment to pass the team sign-in.

The same specs also run in each pull request's CI against the local build,
so a change that breaks them fails before it merges. To run them against a
deployed host yourself:

```sh
E2E_BASE_URL=https://app.levuche.com E2E_SITES_URL=https://levuche.page \
E2E_TARGET=production npx playwright test --project=deployed --project=deployed-phone
```

## Deploying again

**Actions** > **Deploy to Cloudflare** > **Run workflow**, then pick `dev` or
`main`. It tests the branch first. To deploy the same commit again at once,
open its last run there and re-run only its deploy job.

A push deploys only while it is still the newest on its branch (#783). When
several pull requests merge close together, each newer one cancels the older
one's tests, so older runs show as cancelled: that's expected. One whose tests
had just passed is skipped instead; its run is green and says which commit
took over. Running an old push's run again skips it for the same reason, so
use **Run workflow** to put the branch's newest commit back.

### Trying a branch on the dev app

To try a branch end to end before it merges (signed in, with its live pages
at sites-dev.levuche.com), run the same workflow from `dev` and type the
branch's name in **Branch to put on the dev app**. It deploys that branch's
latest commit to the dev app and the dev sites Worker, once that commit's CI
has passed (its pull request's CI counts), and applies its database
migrations to the dev database.

- Everyone using dev sees that branch until the next deploy of dev: a merge
  into dev, or **Run workflow** on `dev` with the box empty.
- Migrations stay applied when dev goes back, so a branch with new
  migrations should be ready to merge.
- The help guides keep dev's copy.
- A run from `main` with a branch name stops: production deploys `main` only.

## Google Analytics and other tags

The app loads tags through Buildbase's Tracking & tags, like levuche.com,
so no tag id lives in the repo. In the production Buildbase console,
Settings > Tracking & tags, attach the GA4 Measurement ID (G-...) to the
"Levuche app" sign-in client. Production has its own client, so the tag
loads only on app.levuche.com; app-dev uses the dev client and stays
untracked unless a tag is attached there too. The cookie banner asks before
anything sets a cookie (Google tags start in Consent Mode with cookies off),
and "Cookie settings" in the account menu opens it again.

Microsoft Clarity is a tag in the same place, attached to the dev client
first. Its hosts are in the CSP (`scripts.clarity.ms`, `*.clarity.ms`),
which the SDK's own list misses.

Clarity's servers fetch the page's stylesheets and fonts themselves to
draw a recording. On app-dev, Cloudflare Access answered them with its
sign-in page, so recordings played back as a grey page with no styles. The
Access application "Levuche dev open paths" (Bypass, everyone) therefore
also holds `app-dev.levuche.com/_next/static`,
`app-dev.levuche.com/backgrounds` and `dev.levuche.com/_next/static`:
built files and stock backgrounds only, the same as in this public repo.
Pages, `/api` and uploads stay behind Access.

Masking: run the Clarity project in **Balanced** (Settings > Masking), not
Strict, which turns every word into dots. Balanced still hides inputs,
numbers and email addresses; the app adds `data-clarity-mask="true"` to
what holds other people's words or details: the Answers list, the Sales
list, report details on `/staff`, the order view and the name and email in
the account menu. Mark any new screen showing visitors', buyers' or
teammates' details the same way.

## Meta ads: pixel and Conversions API

Meta runs entirely through Buildbase's Tracking & tags, like Google
Analytics: no pixel id, token or Meta call lives in the app. In the
Buildbase console, Settings > Tracking & tags:

1. Add a Meta Pixel row with the pixel's id, and attach it to every
   sign-in client the ads should count (the app's and levuche.com's), dev
   first.
2. On that row, turn on Server-side conversions and paste the Conversions
   API token from Events Manager. Buildbase then sends purchases, trials
   and sign-ups from its own servers under the browser's event id, so Meta
   counts each once. Use its Test event code while testing, and clear it after.

A purchase reaches Meta as a website event, with the visitor's consent and
Meta's browser ids, only because the checkout starts in the browser
(`BuyForm`, through the SDK), which writes them onto the Stripe session.
A checkout started on the server goes as a `system_generated` event that
Meta can't tie to an ad, and is skipped as "consent unknown" unless the
row sends when the buyer was never asked. The browser's own Purchase fires
on the page the checkout returns to (`CheckoutReturn`).

From the browser, after a yes to marketing cookies, Buildbase sends
`sign_up` as CompleteRegistration and the app's `lead` (joining the
affiliate program) as Lead. Since Buildbase SDK 1.19.0 the SDK also
reports each sign-up to Buildbase's server, which sends CompleteRegistration
to Meta under the same event id, so a sign-up in a browser that blocks the
pixel still counts. The server sends it after a yes to marketing; when the
visitor was never asked, it follows the row's "Send when the buyer was
never asked"; a no is never sent. The lead stays browser only.

Meta's script host comes from the SDK's list (`TAG_SCRIPT_ORIGINS`);
`www.facebook.com` is under `img-src https:` and in `connect-src`. A
creator's buyers never reach Levuche's pixel: their sales are on
levuche.page, which loads no pixel.

## Christmas ads: what to switch on, and in what order

Levuche's own ads (Christmas 2026, app#269) send people from Facebook,
Instagram and YouTube to Levuche's own pages on levuche.page; the page's
"Make yours" link goes on to the app, where the sign-up and the purchase
happen. Nothing here is on until the owner switches it on, and none of it
is switched on before the legal check below.

**What is counted, and where.**

| Event    | Sent by                                 | Meta                 | Google Ads (YouTube)    | Google Analytics |
| -------- | --------------------------------------- | -------------------- | ----------------------- | ---------------- |
| Sign-up  | Buildbase SDK, browser and its server   | CompleteRegistration | the sign-up conversion  | `sign_up`        |
| Purchase | `CheckoutReturn` and Buildbase's server | Purchase             | the purchase conversion | `purchase`       |
| Login    | Buildbase SDK, browser                  | not sent             | not sent                | `login`          |

The SDK sends no login to ad networks on purpose: a returning customer's
login isn't a conversion, and counting it would credit ads with people
who were already customers. Every event goes after the visitor's yes to
marketing cookies, as the "Meta ads" section above says.

**Per page.** levuche.page and the app are different sites, so an ad's
click id and tags would stop at the page. For the handles in the sites
Worker var `AD_TAGS_SITES`, the Worker passes the visit's `utm_*` and
click id (`fbclid`, `gclid`, …) on to the page's links to levuche.com and
the app, and adds `utm_content=<page>` when the ad doesn't name one
(`sites/src/ad-tags.ts`). In Google Analytics, session campaign and
content then say which ad and which page brought each sign-up and sale;
Meta and Google Ads report per ad, and each ad points at one page.

**Owner steps, after the legal check, dev first:**

1. Meta: the Meta Pixel row and Server-side conversions, as in "Meta
   ads" above, attached to the app's and levuche.com's sign-in clients.
   Check with the Test event code, then clear it.
2. Google Ads (YouTube): a Google Ads row (`AW-…`) in Tracking & tags,
   with the conversion id for the sign-up and the one for the purchase,
   attached to the same clients. Don't also import the same GA4 events
   into Google Ads, or each counts twice. Turn on auto-tagging in Google
   Ads, so ads carry `gclid`.
3. levuche.page: set `AD_TAGS_SITES` in `sites/wrangler.jsonc` to the
   Christmas pages' handle and deploy the sites Worker.
4. Each ad's address: the page, with
   `utm_source=facebook&utm_medium=paid_social&utm_campaign=christmas26&utm_content=<ad name>`
   (YouTube: `utm_source=youtube&utm_medium=paid_video`). Meta adds
   `fbclid` itself.

**The legal check covers** (docs/ANALYTICS.md 10.3 point 5): the privacy
page, which says Levuche doesn't use data for ads; the cookies page
(Meta's `_fbp` and `_fbc`, Google Ads' `_gcl_au`, Buildbase's `bb_attr`);
California's "Do Not Sell or Share" link and honouring Global Privacy
Control for ads; the consent banner's marketing choice for the EU, UK
and Switzerland; and Meta's Business Tools Terms and Google Ads' data
terms, which the owner accepts in those tools. Passing a click id on from
levuche.page is named on the privacy page too.

## Errors (New Relic)

Errors and page timings from creators' browsers go to New Relic Browser
(`src/lib/new-relic.ts`), the way Buildbase's own console does it. It is
off on a deploy until its variables are set. The dev job reads the
repository variables; the production job reads its own `PRODUCTION_`
ones, so a value set for dev never turns New Relic on at app.levuche.com:

| dev (repository variable) | production                         | What                                                 |
| ------------------------- | ---------------------------------- | ---------------------------------------------------- |
| `NEW_RELIC_ACCOUNT_ID`    | `PRODUCTION_NEW_RELIC_ACCOUNT_ID`  | the New Relic account id (a number)                  |
| `NEW_RELIC_BROWSER_KEY`   | `PRODUCTION_NEW_RELIC_BROWSER_KEY` | the browser license key, `NRJS-…` (public by design) |
| `NEW_RELIC_APP_ID`        | `PRODUCTION_NEW_RELIC_APP_ID`      | the app's own browser application id (a number)      |
| `NEW_RELIC_REGION`        | `PRODUCTION_NEW_RELIC_REGION`      | `eu` for an EU account; empty for US                 |

Set the production ones as repository variables or as variables of the
`production` environment (only the production job reads those); they may
hold the same values as dev's. **Leave them empty until levuche.com's
Cookies and Privacy pages name New Relic and Crisp (Levuche/website#126).**
Then set them and run the production deploy again.

They come from New Relic's browser app setup ("copy/paste" method). The
agent sets no cookies and records no sessions, so it isn't behind the
cookie banner. It hides draft and upload tokens before anything leaves the
page. `src/app/error.tsx` and `src/app/global-error.tsx` send the error
with where it was caught and the code the page shows.

Readable stack traces (#165): with the GitHub secret
`NEW_RELIC_USER_API_KEY` (a New Relic **user** key) set, the dev build
makes browser source maps, `scripts/new-relic-sourcemaps.mjs` sends them to
New Relic, and deletes every `.map` before the deploy, so none is served.
The production build does the same with the same secret, but only once
`PRODUCTION_NEW_RELIC_APP_ID` is set. Without them no maps are built. A
failed upload never stops a deploy.

The app Worker's own map isn't sent to Cloudflare (`upload_source_maps` in
`wrangler.jsonc`): it covers OpenNext's built file, with none of `src/` in
it, so it made no error easier to read, and at 60 MiB Cloudflare refuses the
whole deploy ("total sourcemap size is too large").

Server errors from the Workers stay in Cloudflare's Workers observability.
Sending them to New Relic too is a Cloudflare setting, not code: see #204.

## Error alerts (Cloudflare Issues)

The Workers `levuche-app`, `levuche-sites` and `levuche-pictures` have
Workers observability on in their `wrangler.jsonc`, so their errors and 5xx
responses are recorded. Two parts make an alert (#163):

1. **Issues**, turned on by `observability.issues.enabled` in each Worker's
   `wrangler.jsonc`. It groups uncaught exceptions, failed invocations, 5xx
   responses and `console.error` calls. Keep it in the files: a deploy
   without it turns Issues off, whatever was pressed in the dashboard, and
   the alerts then never fire (found on 25 Dec 2026;
   `src/test/error-alerts.test.ts` checks the three files).
2. **An email alert** for each production Worker, set once in the Cloudflare
   dashboard under **Observability** → **Monitors**: a threshold on Workers
   Real-Time Issues, a count of 1 or more a minute, sent to the same address
   as the website's alert. They are "levuche-app errors", "levuche-sites
   errors" and "levuche-pictures errors".

The dev Workers have Issues on too, from the same files, but no alert, so
testing on dev doesn't send mail.

**Try the alerts** with **Send a test alert** on `/staff` (Levuche's team
only, `src/lib/test-alert.ts`), after a release that touched them and now
and then. It writes one error that begins with `TestAlert:`, always the
same one, on the app's Worker. On production one email comes within some
minutes. Press it again two hours later: a second one has to come, although
the first issue is still open, because a real failure can come back too. On
dev there is no mail: look for `TestAlert:` in the Worker's logs.

When no email comes:

1. Look under **Observability** > **Issues** of `levuche-app` for
   `TestAlert:`. Nothing there, or Issues reads off: the newest deploy went
   out without the setting, so check the file and deploy again.
2. The issue is there: open the alert "levuche-app errors", see that it's
   on, that its address is right and that the email isn't in spam.
3. The first email came and the second didn't: the alert only counts new
   issues. Under Issues > **Automations** the issue also needs a trigger for
   coming back after an hour of quiet.

The button tries the app's alert only. For the sites and pictures Workers,
check that Issues reads on and that their alerts are on.

Log with `console.error` only what someone should look into, since each one
can send mail. An AI agent told no (a wrong size, a page that isn't theirs)
is a `console.warn` (`src/lib/agent/call-log.ts`).

`levuche-sites` and `levuche-pictures` keep invocation logs off
(`invocation_logs: false`), so visitors' IPs and user agents aren't stored.
That doesn't hide errors: Issues finds failures without Workers Logs or
tracing. Leave it off.

Source: Cloudflare, Workers Issues, "Investigate issues" ("Issues detection
does not require Workers Logs or tracing") and Workers Logs, "Alert on
application events". That a deploy without the setting turns Issues off is on
the Workers Issues page too.

## Live chat (Crisp)

"Chat with us" in the account menu opens Crisp (`src/lib/crisp.ts`), the
way Buildbase's console offers it. It shows only when the repository
variable `CRISP_WEBSITE_ID` is set (Crisp > Settings > Website settings >
Setup instructions, a public id) for dev, and `PRODUCTION_CRISP_WEBSITE_ID`
(a repository variable or one of the `production` environment, possibly the
same id) for production. Leave the production one empty until
Levuche/website#126 is published. Crisp loads on the first press, so
nobody who never chats gets its cookies. It is told the Buildbase user id,
never an email or a name, and signing out resets its session. Its hosts are in the CSP
(`client.crisp.chat`, `*.crisp.chat` over https and wss).

## Affiliate program

/affiliates (#571) lets anyone signed in join the Levuche affiliate
program. The program lives in Buildbase (Billing > Selling > Affiliates),
one per environment, and the app finds it by the variable
`AFFILIATE_PROGRAM_ID` (the program's id, which Buildbase shows publicly
anyway). It's one name with a value per GitHub environment: set it in the
`development`, `preview` and `production` environments, each with that
environment's program id. An environment's value wins over a repository
variable of the same name, so a repository variable holding the dev id also
serves development and preview, but production must have its own. It's
baked in at build as `NEXT_PUBLIC_AFFILIATE_PROGRAM_ID`, so re-run the
deploy after changing it. The app reads the program from Buildbase's
guest route, which needs no key: the org key is an app-server key, and the
console's `/api/marketplace/*` routes answer it `403 ADMIN_SCOPE_REQUIRED`.
Unset, or with the program paused, /affiliates says the program isn't open.

## Uptime and the status page (Better Stack)

Better Stack Uptime (free plan, #164: 10 checks, 1 status page, Slack and
email alerts) checks every 3 minutes. Down and back-up alerts go by email
and to the private Slack channel `levuche-status-page`:

- **App:** `https://app.levuche.com/api/health`, down unless the answer
  holds `"status":"ok"` (`src/app/api/health/route.ts`).
- **Website:** `https://levuche.com/`.
- **Creator pages:** one live page on `levuche.page`.
- **AI agent connections:**
  `https://app.levuche.com/.well-known/oauth-protected-resource`, what
  agents read before they connect to `/mcp`.
- **App pages:** `https://app.levuche.com/help`, a public page the app
  renders. Alerts only; it is not on the status page.

All but App pages show on the public status page,
https://levuche.betteruptime.com, its own address at Better Stack. The app links to
it from the account menu ("Service status") and the Help page
(`STATUS_URL` in `src/lib/site.ts`); levuche.com links to it from its
footer. Add a new check to the status page too, unless it only overlaps
one already there. Some kinds of check, such as certificate expiry, cost
extra: Better Stack marks them "Billable". Pick another live creator page
for the third check if that one goes offline.

### The status page's own address (#1537)

The links open the status page at its own Better Stack address, which
doesn't use our DNS, so it can be read when levuche.com's DNS fails. That
address is written once per repo: `STATUS_URL` in this repo's
`src/lib/site.ts` and `statusUrl` in the website's `src/lib/site.ts`.

**No custom domain in Better Stack.** While the status page has one, its own
address sends every visitor on to that name, and the page is back on our DNS.
So the custom domain comes off (the status page's settings), and
status.levuche.com, which people may have saved, stays as a redirect of ours:
a proxied `AAAA` record with the value `100::`, and a Redirect Rule in
Cloudflare for that hostname, 302, to the own address. The nightly DNS check
only asks that the name answers.

## The nightly DNS and domain check

The dev run of `nightly.yml` (job "Check DNS and domain names", #1537) runs
`node scripts/dns-check.mjs`. It needs no token and changes nothing:

- **DNS.** For each row of `DNS_RECORDS` in `src/lib/dns-check.ts` it asks a
  public DNS-over-HTTPS resolver (Google's, then Cloudflare's if that one
  doesn't answer) and compares the answers with the row. A proxied name
  (`'cloudflare'`) must answer only addresses in Cloudflare's published
  ranges (read each night from Cloudflare's public `/ips` API), since a
  proxied record's own value, such as `100::`, is never shown. Name
  servers must end with `.ns.cloudflare.com`. A row with a list must answer
  exactly those values. `'present'` only needs an answer; `'unconfirmed'`
  is printed and never fails. A TXT row reads only the lines starting with
  its `prefix` (`v=spf1`, `v=DMARC1`), so a verification token on the same
  name is never read or printed. The wildcard is checked through a made-up
  handle, `nightly-dns-check.levuche.page`.
- **Domain names.** For levuche.com and levuche.page it finds the registry
  in IANA's RDAP list and reads the end date. 30 days or fewer left fails
  the run; 60 or fewer opens an issue "A domain name ends soon" (once, not
  every night) and the run stays green. If the registrar renews names on
  its own about a month ahead, the warning can show for a few weeks each
  year: check the renewal is on and the card works.

A failure opens or adds to the issue "Nightly DNS check failed" (label
`nightly check`). To read it, open the run: the step's log and summary
list every record as it was seen, then the errors. "is missing" means the
name or record is gone; "changed" or "points outside Cloudflare" means
someone edited or unproxied it, or the zone moved; "the resolver could not
get an answer (SERVFAIL)" usually means a broken zone or DNSSEC;
"no resolver answered" or "couldn't read" means the check itself couldn't
look, so run it again before you look further.

**Changing the list.** Edit `DNS_RECORDS` in the same pull request as the
DNS change (adding, removing or unproxying a record), and keep to what
anyone can read in DNS: never a verification token or an account id.
**What is pinned:** the first run (Dec 26, 2026) answered every row. `status.levuche.com` and the mail rows (MX and SPF of levuche.com, DMARC of both domains) are `'present'`: they fail when the record is gone, not when its value changes, so the list names no mail provider or report address. levuche.page has no SPF record and sends no mail, so it has no SPF row. The first run also found that `www.levuche.com` has no record at all, so the redirect rule to levuche.com never runs; that row fails until the owner adds a proxied record for `www`. Run it now with
**Actions > Nightly checks > Run workflow** on `dev`; it also runs the
browser checks. Locally: `node scripts/dns-check.mjs`.

## Caching build files and pictures

`public/_headers` tells Cloudflare's static assets to send
`Cache-Control: public,max-age=31536000,immutable` for `/_next/static/*`.
Those names carry a content hash, so a new build gets new names. Without
the rule Cloudflare sends `max-age=0, must-revalidate` and every repeat
visit re-checks each JS and CSS file. `headers()` in `next.config.ts` can't
reach these files, since the Worker never runs for them.

The ready-made backgrounds under `/backgrounds/*` (small copies included)
get the same year-long rule. A changed background must get a new id, as
`src/lib/background-pictures.ts` says, or visitors keep the old picture.

Pictures at `/files/<id>` are kept for a day in each data centre's Cache
API ([app-data](../.claude/skills/app-data/SKILL.md)), by the pictures
Worker ("Pictures near the visitor" below). The
`X-Edge-Cache` header says whether the copy answered (`HIT`) or D1 and R2
did (`MISS`). The Cache API only works on a custom domain, so preview links
on workers.dev always say `MISS`.

`/files/<id>?w=400` or `800` is a smaller copy, made by the Images
binding (`IMAGES` in `pictures/wrangler.jsonc` and, for previews and local
runs, `wrangler.jsonc`, prod and dev) in AVIF or WebP when
the browser takes them, and kept per width and format the same way
(`Vary: Accept`). Creator pages list these in each picture's `srcset`
(`sites/src/pictures.ts`). It runs on Cloudflare Images' free plan: 5,000
unique copies a month across the account, where each picture at each width
counts once a month whatever the format. Nothing needs turning on. Past the
limit Images refuses new copies (error 9422) without charging, and the route
sends the original with `X-Picture-Copy: original` and an hour's browser
cache, so pages still work and get small copies again next month. Moving to
the paid Images plan is the owner's call.

### Pictures near the visitor

Creator pages load their uploaded pictures and clips from the app's address
(`app.levuche.com/files/<id>`), but the app may run far from the visitor
("Where the app runs" below). So a small Worker of its own, in `pictures/`,
takes that one path:

| Worker                 | Route                         | Deployed from |
| ---------------------- | ----------------------------- | ------------- |
| `levuche-pictures-dev` | `app-dev.levuche.com/files/*` | `dev`         |
| `levuche-pictures`     | `app.levuche.com/files/*`     | `main`        |

A Workers route runs before the custom domain on the same address
(Cloudflare, "Custom Domains", "Interaction with Routes"), so everything
else still reaches the app. It has no `placement`, so it runs in the data
centre nearest the visitor. It answers from that data centre's cache, and
otherwise reads the picture's row (from the nearest copy of the database,
where there is one) and its bytes in R2. It only reads, has no secret, keeps
no request logs and never looks at the app's session cookie, which reaches
it because the address is the app's. app-dev stays behind the team sign-in:
Cloudflare Access asks before any Worker runs.

`deploy.yml` puts it out just before the app, with the token it already has
(Workers Routes: Edit and Zone: Read on `levuche.com`). Both Workers answer
with the same code, `src/lib/serve-picture.ts`; the app's own
`/files/[id]` route is for local runs and pull request previews, and answers
again by itself if the route is ever removed. After each deploy a check
(`e2e/deployed/app.spec.ts`) asks for a picture that isn't there and fails
unless this Worker answered (`X-Served-By: levuche-pictures`).

**To undo it,** in this order:

1. If the app has a `placement` ("Where the app runs" below), take that out
   first, or every picture comes from the eastern US.
2. Take the two "Deploy the pictures Worker" steps out of `deploy.yml`, and
   the check above, and merge. That alone leaves the Worker running as it
   last was.
3. Delete the Worker in the Cloudflare dashboard (Workers & Pages >
   `levuche-pictures` > Settings). Its route goes with it, and the app
   answers the pictures at once.

In a hurry, deleting only its route (Settings > Domains & Routes) hands the
pictures back to the app until the next deploy. Rolling back the app in
Cloudflare doesn't roll this Worker back: it has its own versions.

## What the Worker loads

Cloudflare starts a new copy of the app often: after each deploy, when it is
busy, and when one has been idle. A copy reads the whole Worker before it
answers, so the Worker's size is a wait a creator feels now and then, and it
counts towards the 128 MB of memory a copy has.

**So the build uses webpack** (`next build --webpack` in `package.json`), not
Turbopack, Next.js's default. Turbopack puts a copy of each shared module
into every route's server files: 30 MB of modules, of which 13 MB were
different ones. That is good for browsers and has no setting for the server
(Next.js 16), and OpenNext packs every route into one Worker. `next dev`
stays on Turbopack, so a bundler rule in `next.config.ts` goes under both
`webpack` and `turbopack`. `src/test/worker-size.test.ts` holds the choice.

Measured on 25 Dec 2026 with the same code, in Cloudflare's runtime on one
machine, the middle of five starts:

|                               | Turbopack |  webpack |
| ----------------------------- | --------: | -------: |
| Size of the Worker            |  46.9 MiB | 28.0 MiB |
| Time to start                 |    0.90 s |   0.55 s |
| First request after the start |    0.22 s |   0.21 s |
| Memory after that request     |    375 MB |   259 MB |
| Browser JS, 7 screens, zipped |    1.1 MB |   1.1 MB |
| A build from nothing          |      59 s |     96 s |

Cloudflare's own machines give other seconds, so read them as a comparison.
Minifying the Worker as well (`"minify": true` in `wrangler.jsonc`) made the
start 0.12 s quicker and the first request 0.26 s slower, so it's off.

The styles come out the same, but for one: Safari before 18 shows no blur
behind Buildbase's own dialogs, since webpack adds no `-webkit-` prefix to
that package's CSS.

CI fails a build whose Worker passes 36 MiB (`scripts/worker-size.mjs`). When
that happens, look first for a large library a server file imports and only
the browser needs. On the live app, the start time is in the Cloudflare
dashboard: Workers & Pages > `levuche-app` > Metrics.

**To go back to Turbopack,** take `--webpack` out of the two scripts and out
of the test, and raise the limit in `scripts/worker-size.mjs`. Worth trying
again when Next.js can share modules between routes on the server.

## Where the app runs

By default Cloudflare runs a Worker in the data centre nearest the visitor.
The app's database (D1) has one primary, in the eastern US, so a visitor in
India waits about a quarter of a second for each read a screen makes after
another (measured from Singapore, Dec 2026).

**So it runs beside its database.** `placement` in `wrangler.jsonc` asks
Cloudflare to run the app, dev and production, near AWS `us-east-1` instead.
The visitor's request crosses the world once, and the reads behind it are
short. It's a fixed region and not Smart Placement (`"mode": "smart"`),
which needs steady traffic from several places before it moves a Worker.
If the database ever moves, move this with it.

**What it gained.** Clicks from the app's menu until the screen showed, from
India on 25 Dec 2026, three of each, middle one: dev already ran beside its
database, and production still ran near the visitor.

| Screen   | Beside the database (dev) | Near the visitor (production) |
| -------- | ------------------------: | ----------------------------: |
| Home     |                     0.7 s |                         1.6 s |
| Stats    |                     0.8 s |                         1.7 s |
| Answers  |                     0.7 s |                         1.7 s |
| Settings |                     1.2 s |                         2.6 s |

The two had different pages and data, so read it as about twice as quick,
not to the tenth. Opening a screen by its address gained little.

**To measure it,** signed in, in the browser's console, before and after a
deploy:

```js
for (const path of ['/', '/', '/', '/api/health']) {
  const start = performance.now();
  const answer = await fetch(path, { cache: 'no-store' });
  await answer.text();
  console.log(
    path,
    Math.round(performance.now() - start),
    'ms',
    answer.headers.get('cf-placement')
  );
}
```

`cf-placement` is `remote-` and the data centre's code when the Worker ran
away from the visitor, and `local-` when it didn't.

**What gets slower:**

- An answer that reads no data, such as `/api/health`: it crosses the world
  too.
- Calls to Buildbase, if it's nearer the visitor than the eastern US.
- A font uploaded before app#1148, once for each browser: its old address is
  the app's, which answers with a redirect the browser keeps for a year.

Pictures at `/files/<id>` don't get slower: the pictures Worker answers them
near the visitor ("Pictures near the visitor" above). Build files and
backgrounds come from the data centre nearest the visitor too.

**To undo it,** take the `placement` line out of `wrangler.jsonc` and merge. The
sites Worker (`levuche.page`) and the pictures Worker aren't part of this:
they answer near the visitor.

## Running cost (#549)

**Where to read it.** `/staff/cost` (the Team menu's Running cost) shows
this month so far and last month: each part Cloudflare bills, what's
included in Workers Paid, the cost past that, the total, and the cost for
each million people's visits. It reads Cloudflare's GraphQL Analytics API
and Analytics Engine with the page stats token (`CF_ANALYTICS_TOKEN`,
Account Analytics Read), and visits and own domains from D1. The numbers
are the whole Cloudflare account, dev included. A part Cloudflare can't
answer shows "Can't read", and the total then says "at least".

The prices are in `src/lib/running-cost.ts` (`PRICES`), as read from
Cloudflare's pricing pages on the date in `PRICES.checked`. When Cloudflare
changes a price, change it there and the date with it. CPU time is an
estimate (each Worker's typical request times its requests), since the API
gives no CPU total; Cloudflare's Billing page has the exact figure.

**Budget alert.** The owner sets it once: Manage Account > Billing >
Billable Usage > **Create budget alert**, with a dollar amount for the
month's usage-based spend across every product (Cloudflare, "Budget
alerts"). It sends one email when spend passes it, and blocks nothing.
Billing > **Spend limits** can also cap Workers' request and CPU charges
and email at chosen steps; leave its "Block usage" off, since a block
takes every creator page down. Write the amounts chosen here:

| Alert                                                                                                                                                                                                                                                  | Amount | Set on                        | By                                              |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------ | ----------------------------- | ----------------------------------------------- |
| Budget alert for the month's usage-based spend, every product (Billing > Billable usage). It is the default alert Cloudflare made for the account; no second one was added, since it already matched. Spend limits: none set, so "Block usage" is off. | $10    | 21 Dec 2026, checked and kept | Cloudflare made it; the owner chose to keep $10 |

**Logs.** Workers Logs are billed by size since 1 Dec 2026: 50 GB a month
included on Workers Paid, then $0.25 a GB, plus storage past 10 GB-month
(Cloudflare, "Observability pricing"). The Workers keep console output
but no invocation logs (`wrangler.jsonc`, `sites/wrangler.jsonc`,
`pictures/wrangler.jsonc`), so
pictures and fonts don't add a log line each. The staff view can't read log
volume; Cloudflare's Billing page has it.

**Emails and the contract.** Form answers each send an email through
Buildbase; counting them per page is #539. The Cloudflare pages read for
this name no traffic at which Cloudflare asks for an Enterprise contract;
if it asks, the owner talks to them.

## Font uploads straight to R2

A font a creator uploads (app#1144) goes from the browser straight to the
`FILES` bucket on a presigned address, so a desktop TTF of up to 10 MB
needn't pass through the app. The app signs that address itself
(`src/lib/r2-presign.ts`) with an R2 API token's S3 keys. Make one token
per environment in Cloudflare (**R2** > **Manage API tokens**, Object Read
& Write on that environment's files bucket only) and set, on `levuche-app`
and on `levuche-app-dev` (`--env dev`):

```sh
npx wrangler secret put R2_ACCOUNT_ID          # the account id (32 hex)
npx wrangler secret put R2_FILES_BUCKET        # levuche-files or levuche-files-dev
npx wrangler secret put R2_ACCESS_KEY_ID
npx wrangler secret put R2_SECRET_ACCESS_KEY
```

The browser sends a cross-site PUT, so each files bucket needs a CORS rule
that lets the app's own address PUT with a `Content-Type` header (for
production `https://app.levuche.com`, for dev `https://app-dev.levuche.com`
and the preview links). The CSP already allows
`https://*.r2.cloudflarestorage.com`.

Until all four secrets are set, uploads use the app's own one-time address
(`/api/font-uploads/<token>`), which works the same with no setup. Fonts
are checked right away in the Worker until the `FONT_QUEUE` queue is bound
(app#1145).

## Uploaded fonts on fonts.levuche.page

A font a creator uploads can be served from `fonts.levuche.page`, like the
free catalogue (app#1148), so a page loads it without starting the app.
Bind the `levuche-fonts` bucket to the app as `PUBLIC_FONTS`, in
`wrangler.jsonc`, the same bucket for production and `env.dev` (font ids
never repeat), and on the checker (`fonts-checker/wrangler.jsonc`) too:

```jsonc
{ "binding": "PUBLIC_FONTS", "bucket_name": "levuche-fonts" }
```

It's bound in both, now that the bucket and its domain exist (Dec 22). A
deploy fails if the bucket doesn't, so make it first in a new account
(docs/FONTS.md). Once bound:

- every font kept from then on is also put in the bucket at
  `u/<id>.<ending>`, and a page's design names that address;
- a font kept before keeps its `/fonts/<id>.<ending>` address in the
  design. The first time it's asked for, the app copies it into the bucket
  and answers with a permanent redirect there, so live pages keep working;
- a font taken away (sweep, deleted page) goes from both buckets.

The bucket's CORS rule (any site may read) already covers these files.
Without the binding, everything stays as before: the app serves uploaded
fonts itself.

## Checking uploaded fonts

Uploaded fonts are checked by a second Worker, `levuche-font-checker`
(`fonts-checker/`, app#1145). It takes each upload off a queue, runs it
through OTS (the font sanitiser Chrome and Firefox use) and fontTools in a
container with no internet, and keeps the WOFF2 it makes. Until this is
set up, the app checks fonts itself as before, so nothing breaks.

Once per environment:

```sh
npx wrangler queues create levuche-font-checks
npx wrangler queues create levuche-font-checks-dev
cd fonts-checker
npx wrangler deploy                # builds the container image; needs Docker
npx wrangler deploy --env dev
```

Then bind the queue as a producer on the app, in `wrangler.jsonc` (and the
same under `env.dev` with `levuche-font-checks-dev`), and deploy the app:

```jsonc
"queues": { "producers": [{ "binding": "FONT_QUEUE", "queue": "levuche-font-checks" }] }
```

The checker is deployed on both (Dec 22) and the app binds the queue in
`wrangler.jsonc`. The deploy workflow doesn't build the checker's image;
deploy it with the **Font checker** workflow from the Actions tab
(`.github/workflows/font-checker.yml`): dev from the `dev` branch, and
production from `main`, since the production environment only takes
`main`. Its token needs Queues: Edit and Containers: Edit besides Workers
Scripts: Edit. Deploy the checker before an app whose wrangler.jsonc binds
the queue, or uploads wait on a checker that isn't there.
On a computer without the checker (`npm run dev`, the browser tests'
`e2e/e2e.env`), set `FONT_CHECKS=worker` so the app checks fonts itself;
deploys leave it unset.

### Redeploy the checker when the app's font code changes

The checker isn't code of its own: `fonts-checker/src/worker.ts` checks
each font with the app's `processFontUpload`, and its deploy bundles that
code as it is at that moment. So a release that changes any of these
leaves production checking fonts the old way until the checker is
deployed again:

- `src/lib/font-uploads.ts`, `files.ts`, `font-meta.ts`, `font-faces.ts`,
  `fonts.ts`, `font-origin.ts`, `pictures.ts`, `background-pictures.ts`,
  `clips.ts`, `site.ts` and `versions-kept.ts` (what `worker.ts` imports,
  and what they import);
- `@levuche/ui`'s version in `package.json`, which they import;
- `fonts-checker/` itself.

After such a release reaches `main` and the app has deployed, run the
**Font checker** workflow for `production` from `main`. Do the same for
`dev` from `dev` after such a change merges there. Nothing breaks in
between, since the tables and the queue's messages stay the same, but
uploads skip the new checks.

This is the other half of the rule above. Before the first app deploy that
binds the queue, the checker must already be running. After that, it
follows the app: redeploy it after any app release that changes its code.
A change that also needs a migration, or a new message on the queue, needs
both sides in step: plan that in its pull request.

## Videos in courses

Videos of lessons live at Mux ([COURSES.md](COURSES.md#files)). Until its keys
are there, video says it isn't set up yet and everything else works. The
owner does this once for development and once for production:

1. At [mux.com](https://www.mux.com) make an account for Levuche, with a plan
   that takes a card: the free one keeps 10 videos only. Before creators use
   it, have Mux say in writing that one account may hold many creators' videos.
2. Make two **environments** there, one for development and one for
   production. Never share one: each Worker only knows its own videos.
3. In each environment, **Settings > Access Tokens > Generate new token**, for
   that environment, with **Mux Video: Read and Write** and nothing else. It
   gives `MUX_TOKEN_ID` and `MUX_TOKEN_SECRET`.
4. **Settings > Signing Keys > Generate new key**, for the same environment and
   the product Video. It gives `MUX_SIGNING_KEY_ID` and `MUX_SIGNING_KEY`: the
   private key in base64, copied whole.
5. **Settings > Webhooks > Create new webhook**, for the same environment, to
   `https://app.levuche.com/api/webhooks/video` (development:
   `https://app-dev.levuche.com/api/webhooks/video`). Its signing secret is
   `MUX_WEBHOOK_SECRET`. Without it videos are found by the nightly look, or
   when somebody asks again.
6. Set all five on the app, and the first four on the sites Worker too, which
   plays videos to learners and looks after them each night. Leave out `--env dev` for production:

   ```sh
   npx wrangler secret put MUX_TOKEN_ID --env dev
   npx wrangler secret put MUX_TOKEN_SECRET --env dev
   npx wrangler secret put MUX_SIGNING_KEY_ID --env dev
   npx wrangler secret put MUX_SIGNING_KEY --env dev
   npx wrangler secret put MUX_WEBHOOK_SECRET --env dev
   cd sites   # and the first four again
   ```

7. Upload one short video on dev and look at **Settings > Webhooks** at Mux:
   each message should be answered with 200.
8. Before the first course opens in production, check that the player's
   address is free: no page may have the handle `play`. The name is kept from
   new pages since this was built. This should answer nothing:

   ```sh
   npx wrangler d1 execute DB --remote --command \
     "SELECT kind, site_id FROM handles WHERE handle = 'play'"
   ```

   Then open `https://play.levuche.page/robots.txt`. It should say
   `Disallow: /`. There is no certificate and no DNS record to add: the
   wildcard's cover it. Leave the player out of any cache or page rule.

A signing key that got out: make a new one, set both settings on both Workers,
then delete the old one at Mux. Every link made with it stops at once.

**The bill.** The team hears when a month's video passes $100 and $500, at
Mux's list prices, as an error that begins with `CourseVideoCost:` in the sites
Worker's log. The "levuche-sites errors" alert (see
[Error alerts](#error-alerts-cloudflare-issues)) emails it. For the team's
Slack too, set `TEAM_SLACK_WEBHOOK_URL` on the sites Worker. The sums are
`COST_ALARMS` in `src/lib/courses/media-limits.ts`. Set a spending notice at
Mux as well: this one counts only what our player reports.

## Checking files in courses

PDFs, sound, pictures and other files in lessons go straight to the private
files bucket and are looked at for malware by a Worker of their own,
`levuche-course-checker` (`courses-checker/`): a queue, and ClamAV in a
container with no internet. Until it's there and the app has its queue, the
app takes no such file. The order matters, once for each environment:

1. The bucket: the four `R2_*` secrets and the CORS rule are the same as for
   fonts (above). Under **R2 > the bucket > Settings > Object lifecycle rules**
   add one that deletes `course-files/incoming/` after 7 days, for uploads
   nobody finished.
2. Make the queue, `levuche-course-files-dev` or `levuche-course-files`:

   ```sh
   npx wrangler queues create levuche-course-files-dev
   ```

3. The environment's `CLOUDFLARE_API_TOKEN` in GitHub needs Queues: Edit and
   Containers: Edit beside what it has, D1: Edit and Workers R2 Storage: Edit,
   as for the font checker.
4. Run the **Course file checker** workflow
   (`.github/workflows/course-checker.yml`) from the Actions tab: dev from
   `dev`, production from `main`.
5. Only then bind the queue on the app, in `wrangler.jsonc`, and in `env.dev`
   with `levuche-course-files-dev`. A deploy that binds a queue that isn't
   there fails, so it isn't bound yet:

   ```jsonc
   "queues": {
     "producers": [
       { "binding": "FONT_QUEUE", "queue": "levuche-font-checks" },
       { "binding": "COURSE_FILE_QUEUE", "queue": "levuche-course-files" },
     ],
   },
   ```

6. Set the repository's variable `COURSE_FILE_CHECKS` to `on`. From then the
   workflow also runs every Monday for production, since the lists of known
   malware are put in the image when it's built. Lists older than 14 days are
   said in the log as an error that begins with `CourseFileLists:`.
7. Add an alert for `levuche-course-checker` as the other Workers have
   ([Error alerts](#error-alerts-cloudflare-issues)).

The container needs 4 GB of memory (`standard-1`) and sleeps after 10 minutes
with nothing to do. When it doesn't answer, files stay shut and are tried
again, each hour for a day; then their creator is told to upload them again.
The checker shares code with the app (`src/lib/courses/file-check.ts` and what
it imports): run the workflow again after a release that changes it.

## Copy the pictures of pages published before copying

Since #1324 a publish copies each picture from another site, and the live
page shows the copy. Pages published before that still show the other
site's address. `PICTURES_FROM_APP_ONLY` on the sites Worker stops live
pages loading pictures from anywhere but Levuche, so those pages need
their copies first. A Levuche admin does it by hand, signed in, with
`POST /api/staff/kept-pictures` on the app, ten sites a call, each call's
`next` as the following call's `after` until it's null:

1. **Count** (`{}`): how many pictures on other sites each live page
   shows. Fetches and writes nothing.
2. **Check** (`{ "check": true }`): fetches each picture and lists in
   `left`, for each site, those that couldn't be copied, with a `reason`.
   Writes nothing, to the database or storage. Use it to see beforehand
   which pages would keep a picture from elsewhere.
3. **Run** (`{ "run": true }`): copies them and writes each live version
   over in place, the same version showing the copies. A picture that
   can't be copied stays on the live page exactly as it was, and is listed
   in `left` with why. Run it again to try only what is still on another
   site: a slow host, or a page with more than 40 pictures (`later`).
4. **Deploy the sites Worker.** Its cache is kept by build, so a page shows
   its copies from the next deploy.
5. **Set `PICTURES_FROM_APP_ONLY` to `on`** on the sites Worker, and only
   once a check lists nothing left, or the owner has accepted what is: a
   picture still on another site then stops loading on its page.

The reasons: `refused` (its site answered with an error, in `status`),
`unreachable` (no answer in time, or none at all), `not-a-picture`,
`too-big` (over 5 MB), `cut-off`, `wrong-type` (a GIF or an SVG: only
JPEG, PNG and WebP are kept), `too-large` (wider or taller than a kept
picture may be), `broken`, `full` (the site has no room) and `later`.
Publish itself is unchanged: there, a picture that can't be copied is
left out of the live page, and Publish tells the creator.
