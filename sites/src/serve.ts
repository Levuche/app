// How the sites Worker answers a request (#23): which site and page it's
// for, what state the site is in, and the page itself, cached by version so
// publishing or making another version live shows at once. Drawing the HTML
// is left to a Renderer (sites/src/render.tsx), so this file has no React
// and is tested on its own (sites/src/serve.test.ts).
import type { D1Database } from '@cloudflare/workers-types';
import type { FileBucket } from '../../src/lib/files.ts';
import type {
  PageSnapshot,
  SiteSnapshot,
  SiteStatus,
} from '../../src/lib/db.ts';
import { handleProblem } from '../../src/lib/handle.ts';
import { leftOutOfShowcase } from '../../src/lib/showcase.ts';
import { byHostname } from '../../src/lib/domain-store.ts';
import {
  domainPaid,
  domainReady,
  lapsedTarget,
} from '../../src/lib/domains.ts';
import {
  movedPolicy,
  newestPolicies,
  pinnedPolicies,
  type ShownPolicy,
} from '../../src/lib/policy-pins.ts';
import {
  facePage,
  pageShareCard,
  iconHash,
  readSharingLook,
  SHARE_PICTURE,
  shareCard,
  shareHash,
  sharePictureHash,
  sharePicturePath,
  SITE_ICON_SIDE,
  siteIconHash,
  siteIconPath,
  refCode,
  type ShareCard,
  siteName,
} from '../../src/lib/sharing.ts';
import { movedPage } from '../../src/lib/page-store.ts';
import { countClick, shortLinkFor } from '../../src/lib/short-link-store.ts';
import { shortLinkName, shortLinkTarget } from '../../src/lib/short-links.ts';
import {
  isApex,
  locate,
  movedTo,
  type Located,
  type SitesConfig,
  atOwnDomain,
  buyersBase,
  handleBase,
  isBuyersPath,
  isOurHost,
} from './locate.ts';
import {
  homeRobotsTxt,
  inAppBrowser,
  MAX_SITEMAPS,
  robotsTxt,
  securityHeaders,
  sitemapIndexXml,
  sitemapXml,
  type SitemapPage,
} from './visitor.ts';
import { type PriceConfig, sitePriceHere } from './price.ts';
import { addPings, pingTarget, type LinkTable } from './pings.ts';
import { previewAt, previewHeaders, type PreviewAt } from './preview.ts';
import type { PreviewFound } from '../../src/lib/db.ts';
import { timeLeft } from '../../src/lib/preview-link.ts';
import {
  TEST_COOKIE,
  TEST_QUERY,
  TOOLS_PAGE,
  TOOLS_POLICY_TITLE,
  TOOLS_SCRIPT,
  type ToolOn,
  toolsOn,
  toolsPolicy,
  toolsTag,
} from '../../src/lib/page-tools.ts';
import {
  type EmailToolId,
  emailToolsPolicy,
  readEmailTools,
} from '../../src/lib/email-tool-words.ts';
import {
  toolsPageTitle,
  toolsPolicyHeader,
  toolsScript,
  withTools,
} from './page-tools.ts';
import { carriedAdTags, carryAdTags, levucheHosts } from './ad-tags.ts';
import { withPictureSizes } from './pictures.ts';
import {
  clockHeaders,
  keptClock,
  pageClock,
  type PageClock,
  withPageAge,
} from './page-clock.ts';
import {
  clickMissed,
  countryOf,
  isCounted,
  isPerson,
  NO_SOURCE,
  optedOut,
  pingOff,
  record,
  targetParts,
  type StatsDataset,
} from './stats.ts';
import type { FormEnv, RateLimit } from './forms.ts';
import { asksToConfirm } from '../../src/lib/selling/news-signups.ts';
import type {
  FileNote,
  OrderLink,
  OrderView,
} from '../../src/lib/selling/order.ts';
import type { CallNote } from '../../src/lib/selling/booking.ts';
import { downloadAs } from '../../src/lib/selling/service-progress.ts';
import type { OrderAnswer, OrderChange } from './order.ts';
import type { ShownService } from './service-order.ts';
import {
  formBlockId,
  SENT_QUERY,
  UNLOCK_QUERY,
  type FormState,
} from '../../src/lib/forms.ts';
import { hasStateCookie, STATE_QUERY } from '../../src/lib/page-state-names.ts';
import {
  buyBlockId,
  buyPath,
  pinnedMembership,
  pinnedService,
} from '../../src/lib/selling/buy.ts';
import { buyFormAction, type BuyView, versionSales } from './buy.ts';
import { ACCOUNT_PATH } from '../../src/lib/selling/buyer-access.ts';
import { carryRef, visitRef } from './owner-affiliates.ts';
import { INDEXNOW_KEY } from './search-engines.ts';
import {
  hasMembersOnly,
  MEMBERS_ONLY,
  membersSections,
  publicSnapshot,
} from '../../src/lib/selling/members-only.ts';
import type { MembershipTerms } from '../../src/lib/selling/memberships.ts';
import type { ServiceTerms } from '../../src/lib/selling/services.ts';
import {
  type AccountEnv,
  buyerAccountsOn,
  isAccountPath,
  isAccountPost,
  serveAccount,
} from './account.ts';
import type { AccessView, AccountView } from '@/components/page-account-view';
import type {
  MembershipView,
  MembersView,
} from '@/components/page-members-view';
import {
  type FanTerms,
  programsShown,
  serveFanTerms,
  servePrograms,
} from './affiliate-page.ts';
import {
  PROGRAM_PATH,
  PROGRAM_TERMS_PATH,
  type PublicProgram,
} from '../../src/lib/selling/affiliate-page.ts';
import { joinProgramPath } from '../../src/lib/selling/owner-affiliates.ts';

export interface SitesEnv
  extends SitesConfig, PriceConfig, FormEnv, AccountEnv {
  DB: D1Database;
  /** Who learns what (src/lib/courses/learning-db.ts); may be missing. */
  LEARNING_DB?: D1Database;
  /** "true" on the dev Worker: nothing it serves is ever indexed. */
  SITES_NOINDEX?: string;
  /**
   * "on": pages load pictures only from the app (securityHeaders). Off
   * until pages published before pictures were copied have their copies.
   */
  PICTURES_FROM_APP_ONLY?: string;
  /** Changes with each deploy, so cached pages from an older build aren't used. */
  BUILD_ID?: string;
  /** The app, for links to make a site and to report one. */
  APP_URL?: string;
  /**
   * The marketing website, for "Made with Levuche", "Learn more" and
   * Levuche's own policies: levuche.com in production, dev.levuche.com for
   * the dev Worker (#292).
   */
  WEBSITE_URL?: string;
  /**
   * Analytics Engine dataset for page views and short-link clicks (#167).
   * Missing in local dev and tests, where nothing is recorded.
   */
  PAGE_STATS?: StatsDataset;
  /**
   * Countries where link pings are off (D9, #457): comma-separated codes,
   * such as "DE,AT". Empty by default; set as a Worker var, no code change.
   */
  STATS_PING_OFF?: string;
  /**
   * "on" where search engines are told what changed (search-engines.ts):
   * production only, so a dev page is never sent anywhere.
   */
  INDEXNOW?: string;
  /**
   * Levuche's own sites whose pages carry an ad's utm_ tags and click id on
   * to their links to levuche.com and the app (ad-tags.ts): comma-separated
   * handles, such as "christmas". Empty by default, so nothing is carried.
   */
  AD_TAGS_SITES?: string;
  /**
   * Production only: the dev sites Worker (a service binding). Own domains
   * all reach production through the zone's one catch-all route, so a domain
   * production doesn't know is handed to dev, which looks it up in the dev
   * database. That lets a domain connected on app-dev show the dev page.
   */
  DEV_SITES?: { fetch(request: Request): Promise<Response> };
  /**
   * Secret: GitHub's key for reading public repositories (docs/DEPLOY.md),
   * the same as the app's, to keep live sections up to date (#253). Without
   * it GitHub answers far fewer reads.
   */
  GITHUB_TOKEN?: string;
  /**
   * Twitch's client ID and its secret (docs/DEPLOY.md), the same as the
   * app's, to tell whether a channel is live (#253).
   */
  TWITCH_CLIENT_ID?: string;
  TWITCH_CLIENT_SECRET?: string;
  /** Secret: a Cloudflare token with Account Analytics Read (#460). */
  CF_ANALYTICS_TOKEN?: string;
  /** The account id, passed at deploy from the CLOUDFLARE_ACCOUNT_ID variable. */
  CF_ACCOUNT_ID?: string;
  /** The PAGE_STATS binding's dataset name, for reading it back. */
  PAGE_STATS_DATASET?: string;
  /** Cloudflare's API; set only by tests to a stand-in. */
  CF_API_BASE?: string;
  /**
   * The app's files (R2): for the nightly link-card refresh (#5), and for
   * the file delivered for custom work on the order page (#395). Missing in
   * most tests, where neither runs.
   */
  FILES?: FileBucket;
  /**
   * Secrets: the video host's keys, the same as the app's (docs/DEPLOY.md,
   * "Videos in courses"), for the lesson player and the nightly look at files
   * in lessons.
   */
  MUX_TOKEN_ID?: string;
  MUX_TOKEN_SECRET?: string;
  MUX_SIGNING_KEY_ID?: string;
  MUX_SIGNING_KEY?: string;
  /** Tests on this computer only: where the stand-in host is. */
  MUX_STAND_IN?: string;
  /** What the lesson player says, by learner or visitor (play.ts). */
  PLAY_LIMITER?: RateLimit;
  /** Secret: the team's Slack, as on the app; may be missing. */
  TEAM_SLACK_WEBHOOK_URL?: string;
  /**
   * Secrets: the Buildbase template ids of the own-domain reminder emails
   * (#590), "year ends soon" and "year ended". They differ between dev and
   * production; without them no reminder is sent (docs/DEPLOY.md).
   */
  DOMAIN_SOON_TEMPLATE_ID?: string;
  DOMAIN_ENDED_TEMPLATE_ID?: string;
}

const DEFAULT_APP = 'https://app.levuche.com';
const DEFAULT_WEBSITE = 'https://levuche.com';

/** Why a site address has no page to show. */
export type Missing =
  /** Nobody has this handle. */
  | 'free'
  /** A handle Levuche keeps back. */
  | 'none'
  /** Made, but never published. */
  | 'not-live'
  /** Taken offline by its creator. */
  | 'offline'
  /** Paused by the Levuche team. */
  | 'paused'
  /** The site was deleted. */
  | 'removed'
  /** The site is live, but has no page at this path. */
  | 'no-page'
  /** A preview link that ended (sites/src/preview.ts). */
  | 'preview-ended'
  /** A tools test link that ended (`TEST_QUERY`). */
  | 'test-ended'
  /** A buyer's press at an address their order doesn't stand on: open it. */
  | 'press-again'
  /** Something broke while answering. */
  | 'error';

export type InApp = ReturnType<typeof inAppBrowser>;

/**
 * Levuche's icons, the same as the app's, at the root of every site address
 * (and of levuche.page and the dev host), so a browser's tab and a phone's
 * home screen show one, and nothing asks for an address that isn't there.
 */
export const ICONS = {
  'favicon.ico': 'image/x-icon',
  'favicon.svg': 'image/svg+xml',
  'apple-touch-icon.png': 'image/png',
} as const;

export type IconName = keyof typeof ICONS;

const isIcon = (name: string): name is IconName =>
  Object.prototype.hasOwnProperty.call(ICONS, name);

/** What a preview's badge says: when its link ends, and the address. */
export interface PreviewBadge {
  endsAt: string;
  /** Now, for how long is left. */
  now: Date;
  /** The page's address once it's published, for the note at the top. */
  address: string;
  /**
   * Where "Start over" in the note goes, turning off every page state (C14)
   * the visitor has on; none while they see the page as a new visitor does.
   */
  startOver?: string;
}

export interface Renderer {
  page(input: {
    site: Located;
    page: PageSnapshot;
    snapshot: SiteSnapshot;
    inApp: InApp;
    url: string;
    app: string;
    /** The environment's website (WEBSITE_URL), no slash at the end. */
    website: string;
    /** Ask search engines not to list the page (#7). */
    noindex: boolean;
    /** Google Search Console's code, only on a live Home that has one. */
    searchConsoleCode?: string | null;
    /** The site's sharing picture, as a full address (#7); none on a preview. */
    sharePicture: string | null;
    /** The written policies this page version shows, for the footer (#10). */
    policies: ShownPolicy[];
    /** A form section just sent from this page, and how it went (C7). */
    form?: FormState | null;
    /** Where the page sends the visitor on to at once: a form's next link. */
    refresh?: string;
    /** The visitor's page states (C14): which sections they see. */
    states?: readonly string[];
    /** The creator's browser bar colour and site icon (C17), when set. */
    look?: PageLook;
    /**
     * The selling sections this version was published on sale with (#190),
     * by section id: each draws its confirmed price and a link to its buy
     * page. Any other selling section isn't drawn.
     */
    sales?: Readonly<Record<string, ForSale>>;
    /**
     * A permanent showcase drawn at its own address (owner, 9 Dec 2026):
     * the "Example page" badge, which offers a copy, instead of any other.
     */
    example?: boolean;
    /** Draw the floating "Get your own page" badge (#8). Off when left out. */
    badge?: boolean;
    /**
     * The page owner's affiliate code (`sites.badge_ref`), carried as
     * `ref=` by the badge and "Made with Levuche"; none when left out.
     */
    affiliate?: string | null;
    /** Where the page's own affiliate program is, for the footer (#1018). */
    program?: string | null;
    /** The buyer's account (#381), for the footer of a page that sells. */
    account?: string | null;
    /** A preview link's page (preview.ts): its "Preview only" badge. */
    preview?: PreviewBadge;
    /** "Made with Levuche" in the footer (#659): off with the badge. On when left out. */
    madeWith?: boolean;
    /** When it's drawn (ms), on a page with a clock (page-clock.ts). */
    drawnAt?: number;
  }): string | Promise<string>;
  /** One of the site's policies on a page of its own, at `/{slug}` (#10). */
  policy(input: {
    site: Located;
    policy: ShownPolicy;
    snapshot: SiteSnapshot;
    inApp: InApp;
    app: string;
    /** The environment's website (WEBSITE_URL), no slash at the end. */
    website: string;
    noindex: boolean;
    sharePicture: string | null;
    policies: ShownPolicy[];
    look?: PageLook;
    /** Draw the floating "Get your own page" badge (#8). Off when left out. */
    badge?: boolean;
    /** The page owner's affiliate code, as for `page`. */
    affiliate?: string | null;
    /** As for `page`. */
    program?: string | null;
    /** The buyer's account (#381), for the footer of a page that sells. */
    account?: string | null;
    /** A preview link's page, as for `page`. */
    preview?: PreviewBadge;
    /** "Made with Levuche" in the footer (#659): off with the badge. On when left out. */
    madeWith?: boolean;
  }): string | Promise<string>;
  /**
   * The page's own affiliate programs at `/affiliates`, or with `terms`
   * the fans' terms at `/affiliates/terms` (app#1018).
   */
  program(input: {
    site: Located;
    snapshot: SiteSnapshot;
    inApp: InApp;
    app: string;
    website: string;
    noindex: boolean;
    sharePicture: string | null;
    policies: ShownPolicy[];
    look?: PageLook;
    badge?: boolean;
    affiliate?: string | null;
    /** The page's own address for its program. */
    /** The buyer's account (#381), for the footer. */
    account?: string | null;
    program: string;
    /** Null when Buildbase couldn't be asked. */
    programs: PublicProgram[] | null;
    /** Where a program is joined, in the app. */
    joinHref: (programId: string) => string;
    /** The terms' address; null on a dev deploy that skips them. */
    termsHref: string | null;
    terms?: FanTerms;
    /** "Made with Levuche" in the footer (#659): off with the badge. On when left out. */
    madeWith?: boolean;
  }): string | Promise<string>;
  /**
   * The checkout summary at `/buy/<section id>` (#190): drawn for one
   * buyer, never kept.
   */
  buy(input: {
    site: Located;
    snapshot: SiteSnapshot;
    inApp: InApp;
    app: string;
    website: string;
    policies: ShownPolicy[];
    look?: PageLook;
    view: BuyView;
    /** The page owner's affiliate code, for "Made with Levuche". */
    affiliate?: string | null;
    /** "Made with Levuche" in the footer (#659): off with the badge. On when left out. */
    madeWith?: boolean;
  }): string | Promise<string>;
  /**
   * The order page at `/order` (#191): one guest order, read by its token,
   * in the page's look when the page that sold it is known; drawn for one
   * buyer, never kept. With no site, Levuche's neutral page.
   */
  /** A buyer signing in, and what they bought (#381). */
  account(input: {
    site: Located;
    snapshot: SiteSnapshot | null;
    inApp: InApp;
    app: string;
    website: string;
    policies: ShownPolicy[];
    look?: PageLook;
    /** The page's name, as its buyers know it. */
    name: string;
    view: AccessView | AccountView | MembersView | MembershipView;
    /** Where the page's own pages are: its own domain when it has one. */
    pages: string;
    /** "Made with Levuche" in the footer (#659): off with the badge. On when left out. */
    madeWith?: boolean;
  }): string | Promise<string>;
  order(input: {
    site: Located | null;
    snapshot: SiteSnapshot | null;
    inApp: InApp;
    app: string;
    website: string;
    policies: ShownPolicy[];
    look?: PageLook;
    /** The order page's own address, with no query. */
    url: string;
    order: OrderView | null;
    link: OrderLink | null;
    consent: boolean;
    /** A download that wasn't given, said above the order. */
    fileNote?: FileNote;
    /** The product's short line (#1038). */
    summary?: string;
    /** Custom work (#395): how it's going, its answers and delivery. */
    service?: ShownService | null;
    /** A call's zone, its move or cancel page, or why not (#371). */
    zone?: string;
    change?: OrderChange;
    callNote?: CallNote;
    /** Where this buyer's account is on the page (#381), if it has one. */
    accountHref?: string;
    /** Where the page's own pages are, as for `account`; null with no site. */
    pages: string | null;
    /** "Made with Levuche" in the footer (#659): off with the badge. On when left out. */
    madeWith?: boolean;
  }): string | Promise<string>;
  /** The sharing picture, as PNG bytes (#7). */
  share(input: { card: ShareCard }): Promise<ArrayBuffer>;
  /**
   * A creator's own picture (C17), fetched and cut to `width` × `height`
   * as a JPEG or PNG: their sharing picture or site icon. Null when it
   * can't be read or cut.
   */
  picture(input: {
    src: string;
    width: number;
    height: number;
    format: 'jpeg' | 'png';
  }): Promise<{ bytes: ArrayBuffer; type: string } | null>;
  /** One of Levuche's icons (`ICONS`), as bytes or SVG text. */
  icon(name: IconName): ArrayBuffer | string;
  /** levuche.page itself: what Levuche is, and where to start. */
  intro(input: {
    inApp: InApp;
    url: string;
    app: string;
    /** The environment's website (WEBSITE_URL), no slash at the end. */
    website: string;
    /** What one page costs, read from Buildbase (#284); null names none. */
    price: string | null;
  }): string | Promise<string>;
  missing(input: {
    why: Missing;
    site: Located;
    inApp: InApp;
    url: string;
    app: string;
    /** The environment's website (WEBSITE_URL), no slash at the end. */
    website: string;
    /** For a free address's intro, as `intro`'s; null for any other. */
    price: string | null;
  }): string | Promise<string>;
}

/** A selling section on sale, as the live page draws it (#190). */
export interface ForSale {
  /** The confirmed price, as it will be charged. */
  amount: number;
  currency: string;
  /** Its buy page, a path on the creator's address. */
  buyHref: string;
  /** Pay what you want (#1038): the card names the least, not a price. */
  priceMode?: 'fixed' | 'pwyw';
  minimum?: number | null;
  /** Pay what you want's most (#361): a Tip jar links only amounts within it. */
  maximum?: number | null;
  /** A shipped product (#349): every size's price, for "From" the lowest. */
  choices?: string | null;
  /** A call's confirmed length in minutes (#369). */
  minutes?: number | null;
  /** Custom work (#348) and a membership (#346), as confirmed. */
  service?: ServiceTerms;
  membership?: MembershipTerms;
}

/** What the page's head shows of the creator's own look (C17). */
export interface PageLook {
  /** The colour phones paint their browser's bar, as #rrggbb. */
  barColor: string | null;
  /** The site icon's full address (icon-<hash>.png), in place of Levuche's. */
  icon: string | null;
}

type SiteState =
  | { kind: 'free' | 'none' | 'removed' }
  /** An old handle of a site that has a new one (#31), still held. */
  | { kind: 'moved'; handle: string }
  | {
      kind: 'site';
      siteId: string;
      status: SiteStatus;
      liveVersion: number | null;
      /** The creator hid the site from search engines (#7). */
      hideFromSearch: boolean;
      /** Google Search Console's code, for Home (src/lib/search-console.ts). */
      searchConsoleCode: string | null;
      /** The live page shows the "Get your own page" badge (#8). */
      showBadge: boolean;
      /**
       * The page owner's affiliate code (`sites.badge_ref`): the badge and
       * "Made with Levuche" carry it as `ref=`. Null for none.
       */
      badgeRef: string | null;
      /** The page's owner has an affiliate program open (app#1018). */
      hasProgram: boolean;
      /** When what a live section shows last changed by itself (#253). */
      liveReadAt: string | null;
      /** The email tools its newsletter sign-ups go to (#1936). */
      emailTools: EmailToolId[];
      /** Its own domain, when it's ready and its year is paid (#593). */
      domain: string | null;
      /**
       * A permanent showcase (owner, 9 Dec 2026): never published, but its
       * draft's home page shows here as an example, never indexed.
       */
      example: boolean;
      /**
       * When the site's draft or its settings last changed. Any change to a
       * page, section or arrangement moves it (migration 0001's triggers),
       * and so does each change to the look, so a showcase's kept copy is
       * only ever of the draft as it is now.
       */
      draftAt: string;
    };

/** An own domain's row, as `byHostname` reads it. */
type OwnDomain = NonNullable<Awaited<ReturnType<typeof byHostname>>>;

/**
 * The page an own domain's address shows (#593), or null while the domain
 * isn't ready or its year isn't paid.
 */
const shownAtDomain = (url: URL, own: OwnDomain | null): Located | null =>
  own?.handle && domainReady(own) && domainPaid(own)
    ? atOwnDomain(url, own.handle)
    : null;

/** Where a page's own pages are: its own domain when it has one. */
const pagesBase = (
  state: Extract<SiteState, { kind: 'site' }>,
  site: Located
) => (state.domain ? `https://${state.domain}` : site.base);

/** Whether the creator has a page or policy of their own at this path. */
const isCreators = (
  snapshot: SiteSnapshot | null,
  policies: ShownPolicy[],
  path: string
) =>
  (snapshot?.pages.some((one) => one.path === path) ?? false) ||
  policies.some((one) => one.slug === path);

/** The same for the live page: it wins over the buyer's account (#381). */
async function hasOwnPage(
  env: SitesEnv,
  state: Extract<SiteState, { kind: 'site' }>,
  path: string
): Promise<boolean> {
  if (state.liveVersion === null) return false;
  const [snapshot, policies] = await Promise.all([
    versionSnapshot(env.DB, state.siteId, state.liveVersion),
    pinnedPolicies(env.DB, state.siteId, state.liveVersion),
  ]);
  return isCreators(snapshot, policies, path);
}

/** A handle's site and its state, in one read. */
export async function findSite(
  db: Pick<D1Database, 'prepare'>,
  handle: string
): Promise<SiteState> {
  const row = await db
    .prepare(
      `SELECT h.kind, h.site_id AS siteId, h.free_at AS freeAt,
         s.status, s.live_version AS liveVersion,
         s.hide_from_search AS hideFromSearch, s.show_badge AS showBadge,
         s.search_console_code AS searchConsoleCode,
         s.badge_ref AS badgeRef,
         EXISTS (SELECT 1 FROM owner_programs p
          WHERE p.site_id = s.id AND p.is_open = 1) AS hasProgram,
         (s.showcase_for IS NOT NULL AND s.showcase_permanent = 1
          AND s.showcase_removed_at IS NULL) AS example,
         (SELECT max(l.changed_at) FROM live_reads l
          WHERE l.site_id = s.id) AS liveReadAt,
         (SELECT group_concat(e.tool) FROM email_tools e
          WHERE e.site_id = s.id AND e.connected_at IS NOT NULL) AS emailTools,
         s.draft_changed_at || '_' || s.updated_at AS draftAt,
         (SELECT c.handle FROM handles c WHERE c.site_id = h.site_id
          AND c.kind = 'site') AS current,
         (SELECT d.hostname FROM site_domains d WHERE d.site_id = s.id
          AND d.hostname_status = 'active' AND d.ssl_status = 'active'
          AND d.paid_until > strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) AS domain
       FROM handles h LEFT JOIN sites s ON s.id = h.site_id
       WHERE h.handle = ?1`
    )
    .bind(handle)
    .first<{
      kind: 'site' | 'held' | 'reserved';
      siteId: string | null;
      freeAt: string | null;
      current: string | null;
      status: SiteStatus | null;
      liveVersion: number | null;
      hideFromSearch: 0 | 1 | null;
      searchConsoleCode: string | null;
      showBadge: 0 | 1 | null;
      badgeRef: string | null;
      hasProgram: 0 | 1;
      liveReadAt: string | null;
      emailTools: string | null;
      domain: string | null;
      example: 0 | 1 | null;
      draftAt: string | null;
    }>();
  // A name the app won't let anyone claim (kept for Levuche in code, or
  // read as "levuche") isn't free, so it never offers "Make it yours".
  if (!row) return { kind: handleProblem(handle) ? 'none' : 'free' };
  if (row.kind === 'reserved') return { kind: 'none' };
  // An old handle past its time is free, though its row may still be there.
  if (
    row.kind === 'held' &&
    row.freeAt &&
    row.freeAt <= new Date().toISOString()
  )
    return { kind: handleProblem(handle) ? 'none' : 'free' };
  if (row.kind === 'held' && row.current)
    return { kind: 'moved', handle: row.current };
  if (row.kind === 'held' || !row.siteId || !row.status)
    return { kind: 'removed' };
  return {
    kind: 'site',
    siteId: row.siteId,
    status: row.status,
    liveVersion: row.liveVersion,
    hideFromSearch: row.hideFromSearch === 1,
    searchConsoleCode: row.searchConsoleCode ?? null,
    // Shown unless switched off: a row from before the column shows it.
    showBadge: row.showBadge !== 0,
    // Only a code's own shape: the page's own row, so never per visitor.
    badgeRef: row.badgeRef ? refCode(row.badgeRef) : null,
    hasProgram: row.hasProgram === 1,
    liveReadAt: row.liveReadAt ?? null,
    emailTools: readEmailTools(row.emailTools),
    domain: row.domain ?? null,
    example: row.example === 1,
    draftAt: row.draftAt ?? '',
  };
}

/**
 * `findSite` for a visitor's page view, asked of the nearest read replica
 * first, so page views spread over D1's copies instead of all queueing on
 * the one primary (D1 runs one query at a time per instance, about 1,000
 * small ones a second). Only a live site or a permanent showcase is taken
 * from the copy, which may be a little behind: anything else (free, moved,
 * removed, paused, offline) is asked again of the primary, so a copy that
 * hasn't caught up never turns a visitor away or caches a redirect. A copy
 * that fails is asked of the primary too. A page published or taken down a
 * moment ago may show its previous state for as long as the copy lags
 * (usually well under a second).
 */
export async function findSiteNearby(
  db: D1Database,
  handle: string
): Promise<SiteState> {
  const nearby = (
    db as D1Database & {
      withSession?: (constraint: string) => Pick<D1Database, 'prepare'>;
    }
  ).withSession?.('first-unconstrained');
  if (nearby) {
    const state = await findSite(nearby, handle).catch(() => null);
    if (
      state?.kind === 'site' &&
      ((state.status === 'live' && state.liveVersion !== null) ||
        (state.status === 'unpublished' && state.example))
    )
      return state;
  }
  return findSite(db, handle);
}

/**
 * What a site's sharing picture is drawn from: its home page's profile and
 * its theme (#7). A page beside it has its own (pagePicture).
 */
export async function sitePicture(
  snapshot: SiteSnapshot,
  site: Located,
  page?: PageSnapshot
) {
  const home = facePage(snapshot.pages) ?? page ?? snapshot.pages[0];
  if (!home) return null;
  const card = shareCard(
    home,
    snapshot.theme,
    site,
    readSharingLook(snapshot.settings).picture
  );
  return { card, hash: await shareHash(card) };
}

/**
 * A page's own sharing picture (pageShareCard): the site's, with the page's
 * name on it where the page isn't Home and has no profile.
 */
export async function pagePicture(
  snapshot: SiteSnapshot,
  site: Located,
  page?: PageSnapshot
) {
  const whole = await sitePicture(snapshot, site, page);
  if (!whole || !page) return whole;
  const card = pageShareCard(whole.card, page);
  return card === whole.card ? whole : { card, hash: await shareHash(card) };
}

/** The picture a hash names, of the site or one of its pages, or null. */
async function pictureNamed(
  snapshot: SiteSnapshot,
  site: Located,
  hash: string
) {
  for (const page of snapshot.pages) {
    const picture = await pagePicture(snapshot, site, page);
    if (picture?.hash === hash) return picture;
  }
  return null;
}

/**
 * The creator's site icon (C17), with the hash its address holds, or null
 * when the site uses Levuche's.
 */
export async function siteIcon(snapshot: SiteSnapshot) {
  const src = readSharingLook(snapshot.settings).icon;
  return src ? { src, hash: await iconHash(src) } : null;
}

/** What the page's head shows of the creator's own look (C17). */
async function pageLook(
  snapshot: SiteSnapshot,
  site: Located
): Promise<PageLook> {
  const icon = await siteIcon(snapshot);
  return {
    barColor: readSharingLook(snapshot.settings).barColor,
    icon: icon ? `${site.base}/${siteIconPath(icon.hash)}` : null,
  };
}

/** A published version's snapshot. */
async function wholeSnapshot(db: D1Database, siteId: string, number: number) {
  const row = await db
    .prepare('SELECT snapshot FROM versions WHERE site_id = ?1 AND number = ?2')
    .bind(siteId, number)
    .first<{ snapshot: string }>();
  return row ? (JSON.parse(row.snapshot) as SiteSnapshot) : null;
}

/**
 * A version as visitors get it: with no members-only section in it (#383),
 * so nothing drawn, linked, listed or answered from it can show one. The
 * members area alone reads the whole one (accountAnswer).
 */
export async function versionSnapshot(
  db: D1Database,
  siteId: string,
  number: number
) {
  const whole = await wholeSnapshot(db, siteId, number);
  return whole && publicSnapshot(whole);
}

/** How many versions back a page's sitemap date is looked for. */
const DATED_VERSIONS = 10;

/** What a page says to visitors, without how it's arranged. */
const pageWording = (page: PageSnapshot) =>
  JSON.stringify([
    page.path,
    page.title,
    page.shareTitle ?? null,
    page.shareDescription ?? null,
    page.blocks.map(({ type, props }) => [type, props]),
  ]);

/**
 * The live version's pages, each with when what it says last changed: the
 * publish of the oldest version, going back from the live one, that still
 * says the same. A publish that changed one page leaves the others' dates.
 */
async function datedPages(
  db: D1Database,
  siteId: string,
  version: number
): Promise<SitemapPage[]> {
  const { results } = await db
    .prepare(
      `SELECT snapshot, published_at AS at FROM versions
       WHERE site_id = ?1 AND number <= ?2 ORDER BY number DESC LIMIT ?3`
    )
    .bind(siteId, version, DATED_VERSIONS)
    .all<{ snapshot: string; at: string }>();
  const versions = results.map(({ snapshot, at }) => ({
    at,
    said: new Map(
      publicSnapshot(JSON.parse(snapshot) as SiteSnapshot).pages.map((page) => [
        page.id,
        { page, wording: pageWording(page) },
      ])
    ),
  }));
  return [...(versions[0]?.said.values() ?? [])].map(({ page, wording }) => {
    const other = versions.findIndex(
      (one) => one.said.get(page.id)?.wording !== wording
    );
    const oldest = versions.at(other === -1 ? -1 : other - 1);
    return { path: page.path, hidden: page.hidden, changed: oldest?.at };
  });
}

/** Fewer filled-in sections than this and a page is still to be made. */
const LISTED_SECTIONS = 2;

/**
 * Every site whose sitemap levuche.page's own list names, newest publish
 * first: live, not hidden from search, with more on it than a name. A
 * section counts once it holds some words, a link or a picture's address: a
 * starting page's empty ones aren't drawn. A site
 * on its own domain isn't there: its pages and sitemap are on that domain,
 * which a list on levuche.page can't speak for.
 */
export async function listedSites(
  db: Pick<D1Database, 'prepare'>
): Promise<{ handle: string; changed: string }[]> {
  const { results } = await db
    .prepare(
      `SELECT h.handle, v.published_at AS changed FROM sites s
       JOIN handles h ON h.site_id = s.id AND h.kind = 'site'
       JOIN versions v ON v.site_id = s.id AND v.number = s.live_version
       WHERE s.status = 'live' AND s.hide_from_search = 0
       AND s.showcase_for IS NULL
       AND (SELECT count(*) FROM json_each(v.snapshot, '$.pages') p,
         json_each(p.value, '$.blocks') b
         WHERE json_extract(p.value, '$.hidden') = 0
         AND json_extract(b.value, '$.props.${MEMBERS_ONLY}') IS NULL
         AND EXISTS (SELECT 1 FROM json_tree(b.value, '$.props') t
           WHERE t.type = 'text' AND t.value != '')) >= ${LISTED_SECTIONS}
       AND NOT EXISTS (SELECT 1 FROM site_domains d WHERE d.site_id = s.id
         AND d.hostname_status = 'active' AND d.ssl_status = 'active'
         AND d.paid_until > strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
       ORDER BY v.published_at DESC LIMIT ${MAX_SITEMAPS}`
    )
    .all<{ handle: string; changed: string }>();
  return results;
}

/** The order page and what's under it (#191), below a page's address. */
const ORDER_PATHS: ReadonlySet<string> = new Set([
  'order',
  'order/file',
  'order/invoice',
  'order/work',
  'order/pay',
  'order/invoice-email',
  'order/move',
  'order/cancel',
]);

const MISSING_STATUS: Record<Missing, number> = {
  free: 404,
  none: 404,
  'not-live': 404,
  offline: 404,
  paused: 404,
  removed: 410,
  'no-page': 404,
  'preview-ended': 410,
  'test-ended': 410,
  'press-again': 403,
  error: 500,
};

function headers(
  env: SitesEnv,
  type: string,
  extra: Record<string, string> = {}
) {
  const all = new Headers({
    ...securityHeaders(appUrl(env), {
      ownPictures: env.PICTURES_FROM_APP_ONLY === 'on',
    }),
    'Content-Type': type,
    ...extra,
  });
  if (env.SITES_NOINDEX === 'true')
    all.set('X-Robots-Tag', 'noindex, nofollow');
  return all;
}

const NO_CACHE = { 'Cache-Control': 'no-store' };

const appUrl = (env: SitesEnv) =>
  (env.APP_URL || DEFAULT_APP).replace(/\/+$/, '');

const websiteUrl = (env: SitesEnv) =>
  (env.WEBSITE_URL || DEFAULT_WEBSITE).replace(/\/+$/, '');

/**
 * Where Levuche's own intro lives, when this request is for it: the bare
 * domain, www, or the dev host's root. Null for a site address.
 */
function introHome(url: URL, env: SitesEnv): string | null {
  const domain = (env.SITES_DOMAIN || 'levuche.page').toLowerCase();
  if (isApex(url, env)) return `https://${domain}/`;
  const pathHost = env.SITES_PATH_HOST?.toLowerCase();
  if (
    pathHost &&
    url.hostname.toLowerCase() === pathHost &&
    url.pathname === '/'
  )
    return `https://${pathHost}/`;
  return null;
}

/** A request that isn't for any one site, for the pages that say so. */
const nowhere = (url: URL): Located => ({
  handle: '',
  path: '',
  base: url.origin,
});

/**
 * The page a visitor sees when answering failed: drawn like the other
 * Levuche pages, with plain text only if drawing it fails too.
 */
export async function failed(
  request: Request,
  env: SitesEnv,
  render: Renderer
): Promise<Response> {
  const extra = { ...NO_CACHE, 'X-Robots-Tag': 'noindex, nofollow' };
  const head = request.method === 'HEAD';
  try {
    const url = new URL(request.url);
    const site = nowhere(url);
    const html = await render.missing({
      why: 'error',
      site,
      inApp: inAppBrowser(request.headers.get('User-Agent')),
      // Buyers' pages don't stand at a creator's own domain: its home does.
      url:
        isOurHost(url, env) || !isBuyersPath(atOwnDomain(url, '').path)
          ? url.href
          : `${site.base}/`,
      app: appUrl(env),
      website: websiteUrl(env),
      price: null,
    });
    return new Response(head ? null : html, {
      status: 500,
      headers: headers(env, 'text/html; charset=utf-8', extra),
    });
  } catch {
    return new Response(
      head ? null : 'Something went wrong. Try again in a moment.',
      { status: 500, headers: headers(env, 'text/plain; charset=utf-8', extra) }
    );
  }
}

/**
 * How an order page's outcome is sent (#191). Never kept, never listed,
 * and no address of it goes to another site, the download's included: the
 * query holds the order's token. While the payment is confirming, the page
 * reloads itself every few seconds, with no script.
 */
async function orderAnswer(
  outcome: OrderAnswer,
  {
    env,
    head,
    render,
    inApp,
    app,
    website,
    site,
    pages,
    siteId,
    liveVersion,
    showBadge,
    url,
  }: {
    env: SitesEnv;
    head: boolean;
    render: Renderer;
    inApp: InApp;
    app: string;
    website: string;
    site: Located | null;
    /** Where its own pages are; null with no site. */
    pages: string | null;
    siteId: string | null;
    liveVersion: number | null;
    /** The page shows its badge, and so "Made with Levuche" (#659). */
    showBadge: boolean;
    url: string;
  }
): Promise<Response> {
  const init = (type: string, extra: Record<string, string> = {}) =>
    headers(env, type, {
      ...NO_CACHE,
      'X-Robots-Tag': 'noindex, nofollow',
      'Referrer-Policy': 'no-referrer',
      // Move and cancel post a form (#371): with no-referrer a browser
      // sends it with Origin: null, which our own check refuses. Nothing of
      // the address goes to another site either way.
      ...(outcome.kind === 'page' && outcome.change
        ? { 'Referrer-Policy': 'same-origin' }
        : {}),
      ...extra,
    });
  if (outcome.kind === 'go')
    return new Response(null, {
      status: 303,
      headers: init('text/plain', { Location: outcome.location }),
    });
  if (outcome.kind === 'work')
    // Always saved, never opened here: a creator may send any file type.
    return new Response(head ? null : outcome.body, {
      status: 200,
      headers: init('application/octet-stream', {
        'Content-Disposition': downloadAs(outcome.name),
        'Content-Length': String(outcome.size),
      }),
    });
  if (outcome.kind === 'invoice')
    return new Response(head ? null : outcome.pdf, {
      status: 200,
      headers: init('application/pdf', {
        'Content-Disposition': 'attachment; filename="invoice.pdf"',
      }),
    });
  if (outcome.kind === 'refused')
    return new Response(null, {
      status: outcome.status,
      headers: init('text/plain'),
    });
  if (outcome.kind === 'slow')
    return new Response(
      head ? null : 'That’s a lot at once. Try again in a minute.',
      {
        status: 429,
        headers: init('text/plain; charset=utf-8', { 'Retry-After': '60' }),
      }
    );
  if (outcome.kind === 'busy')
    return new Response(
      head
        ? null
        : 'We can’t read this order right now. Try again in a moment.',
      {
        status: 503,
        headers: init('text/plain; charset=utf-8', { 'Retry-After': '5' }),
      }
    );
  // The page's look, from its live version: a paused page has one too.
  const [snapshot, policies] =
    siteId && liveVersion !== null
      ? await Promise.all([
          versionSnapshot(env.DB, siteId, liveVersion),
          pinnedPolicies(env.DB, siteId, liveVersion),
        ])
      : [null, []];
  const html = await render.order({
    site,
    snapshot,
    inApp,
    app,
    website,
    policies,
    look: snapshot && site ? await pageLook(snapshot, site) : undefined,
    url,
    order: outcome.order,
    link: outcome.link,
    consent: outcome.consent,
    fileNote: outcome.fileNote,
    summary: outcome.summary,
    service: outcome.service,
    zone: outcome.zone,
    change: outcome.change,
    callNote: outcome.callNote,
    accountHref:
      site && buyerAccountsOn(env) ? `${site.base}/${ACCOUNT_PATH}` : undefined,
    pages,
    madeWith: showBadge,
  });
  const shown = init(
    'text/html; charset=utf-8',
    outcome.order?.standing === 'confirming' ? { Refresh: '3' } : {}
  );
  // Pay the rest (#395) goes on to the checkout, as /buy does.
  if (outcome.order?.parts?.payNow)
    shown.set(
      'Content-Security-Policy',
      (shown.get('Content-Security-Policy') ?? '').replace(
        "form-action 'self'",
        `form-action ${buyFormAction(env.CHECKOUT_HOSTS)}`
      )
    );
  return new Response(head ? null : html, {
    status: outcome.status,
    headers: shown,
  });
}

/**
 * A buyer's sign-in or account (#381) as a response, never kept and never
 * indexed; null when the creator's own page or policy has the address.
 */
async function accountAnswer(
  state: Extract<SiteState, { kind: 'site' }>,
  site: Located,
  {
    request,
    url,
    env,
    render,
    inApp,
    app,
    website,
    later,
  }: {
    request: Request;
    url: URL;
    env: SitesEnv;
    render: Renderer;
    inApp: InApp;
    app: string;
    website: string;
    later: (work: Promise<unknown>) => void;
  }
): Promise<Response | null> {
  const { siteId, liveVersion } = state;
  const pages = pagesBase(state, site);
  // The page's look, from its live version: a paused page has one too.
  const [snapshot, policies] =
    liveVersion !== null
      ? await Promise.all([
          versionSnapshot(env.DB, siteId, liveVersion),
          pinnedPolicies(env.DB, siteId, liveVersion),
        ])
      : [null, []];
  if (isCreators(snapshot, policies, site.path)) return null;
  const name = siteName(snapshot?.pages ?? [], site.handle);
  const outcome = await serveAccount({
    request,
    url,
    env,
    siteId,
    base: site.base,
    pages,
    path: site.path,
    name,
    app,
    // Read again, whole, only for a member whose tier opens them.
    sections: async (opens) => {
      const whole =
        liveVersion === null
          ? null
          : await wholeSnapshot(env.DB, siteId, liveVersion);
      if (!whole || !hasMembersOnly(whole)) return [];
      return membersSections(
        state.liveReadAt
          ? await (
              await import('../../src/lib/live-refresh.ts')
            ).withLiveReads(env.DB, siteId, whole)
          : whole,
        opens
      );
    },
    later,
  });
  if (!outcome) return null;
  const head = request.method === 'HEAD';
  const init = (type: string, extra: Record<string, string> = {}) =>
    headers(env, type, {
      ...NO_CACHE,
      'X-Robots-Tag': 'noindex, nofollow',
      // The link's token is in the address. Not no-referrer: then a browser
      // posts the form with Origin: null, which our own check refuses.
      'Referrer-Policy': 'same-origin',
      Vary: 'Cookie, User-Agent',
      ...extra,
    });
  if (outcome.kind === 'refused')
    return new Response(null, {
      status: outcome.status,
      headers: init('text/plain'),
    });
  if (outcome.kind === 'slow')
    return new Response(
      head ? null : 'That’s a lot at once. Try again in a minute.',
      {
        status: 429,
        headers: init('text/plain; charset=utf-8', { 'Retry-After': '60' }),
      }
    );
  if (outcome.kind === 'go') {
    const redirect = init('text/plain', { Location: outcome.location });
    if (outcome.cookie) redirect.append('Set-Cookie', outcome.cookie);
    return new Response(null, { status: 303, headers: redirect });
  }
  const html = await render.account({
    site,
    snapshot,
    inApp,
    app,
    website,
    policies,
    look: snapshot ? await pageLook(snapshot, site) : undefined,
    name,
    view: outcome.view,
    pages,
    madeWith: state.showBadge,
  });
  return new Response(head ? null : html, {
    status: outcome.status,
    headers: init(
      'text/html; charset=utf-8',
      outcome.status === 503 ? { 'Retry-After': '60' } : {}
    ),
  });
}

/** The answer to one request to the sites Worker. */
export async function serve(
  request: Request,
  env: SitesEnv,
  render: Renderer,
  cache?: Cache,
  /** Work to finish after the answer is sent (the Worker's waitUntil). */
  later: (work: Promise<unknown>) => void = () => undefined
): Promise<Response> {
  const head = request.method === 'HEAD';
  const url = new URL(request.url);
  // A creator's own domain (#593): any host that isn't Levuche's reaches
  // here through Cloudflare for SaaS. Its row is read once, for all that
  // follows. When the database is out of reach, `lost` keeps why, so the
  // page's last copy can still answer below.
  let own: OwnDomain | null = null;
  let lost: { error: unknown } | null = null;
  if (!isOurHost(url, env)) {
    try {
      own = await byHostname(env.DB, url.hostname.toLowerCase());
    } catch (error) {
      lost = { error };
    }
    // A domain this database doesn't know, on production, may be one
    // connected on app-dev: dev answers it, pings and forms included.
    if (env.DEV_SITES && !own && !lost) return env.DEV_SITES.fetch(request);
  }
  // A link's ping (#457) always gets 204; a form section's send (C7) is
  // the only other POST a site takes.
  if (request.method === 'POST' && isPingAddress(request.url))
    return countPing(request, env, render, own, cache);
  // Or a locked link's code (#513).
  const unlockId = formBlockId(url, UNLOCK_QUERY);
  const post =
    request.method === 'POST' &&
    (formBlockId(url) !== null || unlockId !== null);
  // The buy page's press (#190), at /buy/<section id>.
  const buyPost =
    request.method === 'POST' && !post && /\/buy\/[^/]+$/.test(url.pathname);
  // A booking's move or cancel (#371), at /order/move and /order/cancel, and
  // paying the rest of a deposit (#395), at /order/pay, and asking for the
  // invoice by email, at /order/invoice-email.
  const orderPost =
    request.method === 'POST' &&
    !post &&
    /\/order\/(move|cancel|pay|invoice-email)$/.test(url.pathname);
  // Signing in and out as a buyer (#381), at /access and /account/sign-out.
  const accountPost =
    request.method === 'POST' &&
    !post &&
    isAccountPost(url.pathname) &&
    buyerAccountsOn(env);
  if (
    request.method !== 'GET' &&
    !head &&
    !post &&
    !buyPost &&
    !orderPost &&
    !accountPost
  )
    return new Response(null, {
      status: 405,
      headers: headers(env, 'text/plain', { Allow: 'GET, HEAD' }),
    });
  const answer = (body: BodyInit | null, status: number, init: Headers) =>
    new Response(head ? null : body, { status, headers: init });

  const noindex = env.SITES_NOINDEX === 'true';
  const inApp = inAppBrowser(request.headers.get('User-Agent'));
  const app = appUrl(env);
  const website = websiteUrl(env);

  // The check after each deploy (deploy.yml): whether this Worker is set
  // up to take orders, as yes or no only, on levuche.page itself and the
  // dev host. No page or person is read.
  const pathHostOwn = env.SITES_PATH_HOST?.toLowerCase();
  if (
    url.pathname === '/_health' &&
    (isApex(url, env) ||
      (!!pathHostOwn && url.hostname.toLowerCase() === pathHostOwn))
  ) {
    const { sellingHealth } = await import('./buy.ts');
    return answer(
      JSON.stringify(await sellingHealth(env)),
      200,
      headers(env, 'application/json; charset=utf-8', {
        'Cache-Control': 'no-store',
        'X-Robots-Tag': 'noindex',
      })
    );
  }

  // The icons, at the root of every host, whatever state its site is in.
  const iconName = url.pathname.slice(1);
  if (isIcon(iconName))
    return answer(
      render.icon(iconName),
      200,
      headers(env, ICONS[iconName], {
        // No noindex: Google must be free to read an icon to show it.
        'Cache-Control': 'public, max-age=86400',
      })
    );

  // The public key that says a notice to search engines comes from this
  // address, whatever state its site is in: one is sent when it goes too.
  if (url.pathname === `/${INDEXNOW_KEY}.txt`)
    return answer(
      INDEXNOW_KEY,
      200,
      headers(env, 'text/plain; charset=utf-8', {
        'Cache-Control': 'public, max-age=86400',
        'X-Robots-Tag': 'noindex',
      })
    );

  // A preview link (preview.ts): levuche.page/preview/<handle>/<code>, or
  // the dev host's, whatever state the page is in.
  const preview = previewAt(url, env);
  if (preview) {
    if (request.method !== 'GET' && !head)
      return new Response(null, {
        status: 405,
        headers: previewHeaders(
          headers(env, 'text/plain', { Allow: 'GET, HEAD' })
        ),
      });
    const drawn = await drawPreview(env, render, preview, {
      inApp,
      app,
      website,
      url,
      cookie: request.headers.get('Cookie'),
    });
    // A tap on a link that turns a page state on or off (C14): kept for this
    // preview alone, then on to it. A HEAD changes nothing, as on a live page.
    if ('goOn' in drawn) {
      const redirect = previewHeaders(
        headers(env, 'text/plain', { Location: drawn.goOn })
      );
      if (drawn.setCookie && !head)
        redirect.append('Set-Cookie', drawn.setCookie);
      return new Response(null, { status: 303, headers: redirect });
    }
    return answer(
      drawn.html,
      drawn.status,
      previewHeaders(headers(env, 'text/html; charset=utf-8'))
    );
  }

  // levuche.page/order (#191), the receipt's link for every page: on to
  // the /order of the page that sold the order.
  const pathHost = env.SITES_PATH_HOST?.toLowerCase();
  const onPathHost = !!pathHost && url.hostname.toLowerCase() === pathHost;
  if (url.pathname === '/order' && (onPathHost || isApex(url, env))) {
    const { serveApexOrder } = await import('./order.ts');
    const domain = (env.SITES_DOMAIN || 'levuche.page').toLowerCase();
    const outcome = await serveApexOrder({
      request,
      url,
      env,
      base: (handle) =>
        onPathHost
          ? `https://${pathHost}/${handle}`
          : `https://${handle}.${domain}`,
    });
    return orderAnswer(outcome, {
      env,
      head,
      render,
      inApp,
      app,
      website,
      site: null,
      pages: null,
      siteId: null,
      liveVersion: null,
      showBadge: true,
      url: `${url.origin}/order`,
    });
  }

  // levuche.page itself (and the dev host's root) introduces Levuche, with
  // a way to start and a way to read more. www and any other path go to it.
  const home = introHome(url, env);
  if (home) {
    if (url.pathname === '/robots.txt')
      return answer(
        noindex ? robotsTxt(null) : homeRobotsTxt(home),
        200,
        headers(env, 'text/plain; charset=utf-8')
      );
    const target = new URL(home);
    // The list of every page's own sitemap, for search engines. Read from
    // the database once an hour in each data centre.
    if (
      url.pathname === '/sitemap.xml' &&
      url.host === target.host &&
      !noindex
    ) {
      const key = new Request('https://cache.levuche.invalid/sitemaps');
      const kept = await cache?.match(key);
      const xml = kept
        ? await kept.text()
        : sitemapIndexXml(
            (await listedSites(env.DB)).map(({ handle, changed }) => ({
              base: `https://${handle}.${target.host}`,
              changed,
            }))
          );
      const type = 'application/xml; charset=utf-8';
      const keep = { 'Cache-Control': 'public, max-age=3600' };
      if (cache && !kept)
        later(
          cache
            .put(
              key,
              new Response(xml, { headers: { 'Content-Type': type, ...keep } })
            )
            .catch(() => undefined)
        );
      return answer(xml, 200, headers(env, type, keep));
    }
    if (url.host !== target.host || url.pathname !== '/')
      return Response.redirect(home, 301);
    return answer(
      await render.intro({
        inApp,
        url: home,
        app,
        website,
        price: await sitePriceHere(env, request),
      }),
      200,
      headers(env, 'text/html; charset=utf-8', {
        // private: the price is the visitor's country's, so no shared
        // copy may answer someone in another one.
        'Cache-Control': 'private, max-age=300',
        Vary: 'User-Agent',
      })
    );
  }
  // The page's last copy in this data centre, for when the database is out
  // of reach; with none, the error goes on to the error page.
  const lastCopy = async (at: Located, error: unknown) => {
    const last =
      post || buyPost
        ? undefined
        : await cache
            ?.match(
              lastKey(
                at,
                inApp ?? 'web',
                pingOff(env.STATS_PING_OFF, countryOf(request)),
                env.BUILD_ID ?? 'dev'
              )
            )
            .catch(() => undefined);
    if (!last) throw error;
    const robots = last.headers.get('X-Robots-Tag');
    return answer(
      withPageAge(await last.text(), keptClock(last), Date.now()),
      200,
      headers(env, 'text/html; charset=utf-8', {
        ...NO_CACHE,
        ...(robots && !noindex ? { 'X-Robots-Tag': robots } : {}),
        'X-Levuche-Cache': 'fallback',
      })
    );
  };

  // A buyer's order, sign-in or purchases asked for at a creator's own
  // domain: on to the same path at the page's levuche.page address, where
  // they stand. A browser holds a form's redirect to the page's own address,
  // so a press gets a page with a link there instead.
  const toBuyersAddress = async (handle: string, path: string) => {
    const base = handleBase(handle, env);
    const never = {
      ...NO_CACHE,
      'X-Robots-Tag': 'noindex, nofollow',
      'Referrer-Policy': 'no-referrer',
    };
    // A file is only handed out from the order page itself, so a press there
    // goes to that page, with the same link.
    const to = /^order\/(file|invoice|work)$/.test(path)
      ? `${base}/order${url.search}`
      : lapsedTarget(base, url);
    if (request.method !== 'POST')
      return new Response(null, {
        status: 302,
        headers: headers(env, 'text/plain', {
          ...never,
          Location: to,
        }),
      });
    let open = lapsedTarget(base, url);
    if (path === 'order/pay' || path === 'order/invoice-email') {
      // Presses whose link is in the form, not the address.
      const { postedLink } = await import('./order.ts');
      const link = await postedLink(request);
      open = `${base}/order${link ? `?${new URLSearchParams({ order: link.orderId, token: link.token })}` : ''}`;
    }
    return answer(
      await render.missing({
        why: 'press-again',
        // Without the query or a link's own path: they stay out of the head.
        site: { handle, base, path: path.split('/')[0] },
        inApp,
        url: open,
        app,
        website,
        price: null,
      }),
      MISSING_STATUS['press-again'],
      headers(env, 'text/html; charset=utf-8', never)
    );
  };

  let site = locate(url, env);
  // A tools test link (docs/SITES.md, "Tools on a page"), at the page's own
  // levuche.page address: only for whoever has the link or its cookie.
  if (site && (request.method === 'GET' || head)) {
    const test = await serveToolTest(env, render, request, url, site, {
      inApp,
      app,
      website,
      onPathHost,
    });
    if (test) return head ? new Response(null, test) : test;
  }
  // An own domain, ready and paid, shows the page with the domain as its
  // address; set up but unpaid (the year ended or was refunded), it sends
  // visitors to the same path at the levuche.page address, never with a
  // lasting redirect, so renewing brings it back.
  let ownDomain = false;
  // With no row, whose page it is isn't known, but its copy is kept by
  // address.
  if (lost) return lastCopy(atOwnDomain(url, ''), lost.error);
  if (own?.handle) {
    site = shownAtDomain(url, own);
    const { path } = atOwnDomain(url, own.handle);
    if (!site && isBuyersPath(path)) return toBuyersAddress(own.handle, path);
    if (!site)
      return new Response(null, {
        status: 302,
        headers: headers(env, 'text/plain', {
          Location: lapsedTarget(handleBase(own.handle, env), url),
          'Cache-Control': 'public, max-age=300',
        }),
      });
    ownDomain = true;
  }
  if (!site) {
    if (url.pathname === '/robots.txt')
      return answer(
        robotsTxt(null),
        200,
        headers(env, 'text/plain; charset=utf-8')
      );
    // An address no handle could have (too short, two levels deep): the
    // same page as a name kept back, rather than bare text.
    return answer(
      await render.missing({
        why: 'none',
        site: nowhere(url),
        inApp,
        url: url.href,
        app,
        website,
        price: null,
      }),
      404,
      headers(env, 'text/html; charset=utf-8', {
        ...NO_CACHE,
        'X-Robots-Tag': 'noindex, nofollow',
      })
    );
  }

  let state: SiteState;
  try {
    // A visitor's page view reads a nearby copy; a form, a buy and the
    // rest read the primary, as they act on what they read.
    state =
      post || buyPost
        ? await findSite(env.DB, site.handle)
        : await findSiteNearby(env.DB, site.handle);
  } catch (error) {
    // The database is out of reach: the page's last copy in this data
    // centre answers, if there is one, rather than an error page.
    return lastCopy(site, error);
  }

  // The site's old handle (#31): the same page at its new address, for as
  // long as the old one is held. Kept an hour, as the old name is freed in
  // the end and someone else may take it.
  if (state.kind === 'moved')
    return new Response(null, {
      status: 301,
      headers: headers(env, 'text/plain', {
        Location: movedTo(site, state.handle, url),
        'Cache-Control': 'public, max-age=3600',
      }),
    });
  // Orders, sign-in and "Your purchases" stand on the levuche.page address,
  // also when the page has its own domain. A creator's own page at one of
  // those addresses stands with their other pages.
  const forBuyers =
    state.kind === 'site' &&
    (ownDomain || state.domain !== null) &&
    isBuyersPath(site.path) &&
    (ORDER_PATHS.has(site.path) || !(await hasOwnPage(env, state, site.path)));
  if (forBuyers && ownDomain) return toBuyersAddress(site.handle, site.path);
  // A page with its own domain ready and paid: its levuche.page address
  // sends visitors there, same path and query. Kept an hour, as the year
  // can end, and then this address shows the page again. Not for buyers'
  // pages, nor the site icon they show.
  if (
    state.kind === 'site' &&
    state.domain &&
    !ownDomain &&
    !post &&
    !forBuyers &&
    siteIconHash(site.path) === null
  ) {
    const target = new URL(
      `https://${state.domain}/${site.path
        .split('/')
        .filter(Boolean)
        .map(encodeURIComponent)
        .join('/')}`
    );
    target.search = url.search;
    return new Response(null, {
      status: 301,
      headers: headers(env, 'text/plain', {
        Location: target.href,
        'Cache-Control': 'public, max-age=3600',
      }),
    });
  }
  const live =
    state.kind === 'site' &&
    state.status === 'live' &&
    state.liveVersion !== null
      ? state
      : null;

  // A site its creator hid from search can still be crawled, so search
  // engines read its noindex and drop it; it just offers no sitemap.
  if (site.path === 'robots.txt')
    return answer(
      robotsTxt(live && !noindex ? site.base : null, !live?.hideFromSearch),
      200,
      headers(env, 'text/plain; charset=utf-8', {
        'Cache-Control': 'public, max-age=300',
      })
    );

  const missing = async (why: Missing) =>
    answer(
      await render.missing({
        why,
        site,
        inApp,
        url: url.href,
        app,
        website,
        // Only a free address shows the intro, with its price.
        price: why === 'free' ? await sitePriceHere(env, request) : null,
      }),
      MISSING_STATUS[why],
      headers(env, 'text/html; charset=utf-8', {
        ...NO_CACHE,
        'X-Robots-Tag': 'noindex, nofollow',
      })
    );

  // The order page (#191), on any page that sold something, whatever
  // state the page is in now: a buyer keeps what they paid for.
  if (ORDER_PATHS.has(site.path)) {
    if (state.kind !== 'site' || state.status === 'deleted')
      return missing(state.kind === 'site' ? 'removed' : state.kind);
    const { serveOrder } = await import('./order.ts');
    const outcome = await serveOrder({
      request,
      url,
      env,
      siteId: state.siteId,
      file: site.path === 'order/file',
      invoice: site.path === 'order/invoice',
      work: site.path === 'order/work',
      pay: site.path === 'order/pay',
      invoiceEmail: site.path === 'order/invoice-email',
      later,
      change:
        site.path === 'order/move'
          ? 'move'
          : site.path === 'order/cancel'
            ? 'cancel'
            : null,
      orderPath: `${new URL(site.base).pathname.replace(/\/+$/, '')}/order`,
    });
    return orderAnswer(outcome, {
      env,
      head,
      render,
      inApp,
      app,
      website,
      site,
      pages: pagesBase(state, site),
      siteId: state.siteId,
      liveVersion: state.liveVersion,
      showBadge: state.showBadge,
      url: `${site.base}/order`,
    });
  }

  // A buyer's account (#381), on any page that isn't deleted, as the order
  // page is: a page or policy the creator has at the address wins.
  if (isAccountPath(site.path) && buyerAccountsOn(env)) {
    if (state.kind !== 'site' || state.status === 'deleted')
      return missing(state.kind === 'site' ? 'removed' : state.kind);
    const answered = await accountAnswer(state, site, {
      request,
      url,
      env,
      render,
      inApp,
      app,
      website,
      later,
    });
    if (answered) return answered;
  }
  if (accountPost)
    return new Response(null, {
      status: 405,
      headers: headers(env, 'text/plain', { Allow: 'GET, HEAD' }),
    });

  if (!live) {
    if (state.kind !== 'site') return missing(state.kind);
    // A permanent showcase shows its draft's pages as an example.
    if (state.example && state.status === 'unpublished') {
      // Drawn once per data centre and browser kind for each state of the
      // draft, then kept there as a live page's version is. The site's row
      // is read on every visit first, so a showcase that was removed or
      // isn't permanent any more never gets here, kept copy or not.
      // Browsers still keep nothing.
      const key = new Request(
        `https://cache.levuche.invalid/${site.handle}/example/${encodeURIComponent(site.path)}?b=${inApp ?? 'web'}&draft=${encodeURIComponent(state.draftAt)}&build=${env.BUILD_ID ?? 'dev'}&base=${encodeURIComponent(site.base)}`
      );
      const kept = await cache?.match(key);
      const html = kept
        ? await kept.text()
        : await drawExample(env, render, site, state.siteId, {
            inApp,
            url: url.href,
            app,
            website,
          });
      if (!html) return missing(site.path ? 'no-page' : 'not-live');
      if (cache && !kept)
        later(
          cache
            .put(
              key,
              new Response(html, {
                headers: {
                  'Content-Type': 'text/html; charset=utf-8',
                  'Cache-Control': 'public, max-age=86400',
                },
              })
            )
            .catch(() => undefined)
        );
      return answer(
        html,
        200,
        headers(env, 'text/html; charset=utf-8', {
          ...NO_CACHE,
          'X-Robots-Tag': 'noindex, nofollow, noarchive',
          Vary: 'User-Agent',
          'X-Levuche-Cache': kept ? 'hit' : 'miss',
        })
      );
    }
    return missing(
      state.status === 'offline'
        ? 'offline'
        : state.status === 'paused'
          ? 'paused'
          : state.status === 'deleted'
            ? 'removed'
            : 'not-live'
    );
  }

  const version = live.liveVersion!;
  // The tools the owner turned on (src/lib/page-tools.ts): on the page's own
  // domain only, and read with its row, so a change or a stop counts from
  // the next visit on.
  const tools = ownDomain
    ? toolsOn(own?.tools, own?.toolStops, live.siteId)
    : [];
  if (tools.length && site.path === TOOLS_SCRIPT)
    return answer(
      toolsScript(),
      200,
      headers(env, 'text/javascript; charset=utf-8', {
        'Cache-Control': 'public, max-age=86400',
        'Cross-Origin-Resource-Policy': 'same-origin',
        'X-Robots-Tag': 'noindex',
      })
    );
  const hidden = live.hideFromSearch;
  const badge = live.showBadge;
  const affiliate = live.badgeRef;
  // Google looks for its code on Home alone, so only Home's copy has it.
  const searchConsoleCode = site.path ? null : live.searchConsoleCode;
  // The page's own affiliate program (app#1018), linked from its footer.
  const program =
    live.hasProgram && programsShown(env)
      ? `${site.base}/${PROGRAM_PATH}`
      : null;
  // Buyers sign in here (#381), linked from the footer of a page that sells.
  const accounts = buyerAccountsOn(env);
  // A person's GET is counted (#167): not HEAD, the robots that read a link
  // before anyone opens it, prefetches or scripts (#456). A visitor who
  // sent Global Privacy Control or Do Not Track writes no point at all (D5).
  const person = !head && isPerson(request);
  const counted = person && !optedOut(request.headers);
  const visit = { siteId: live.siteId, path: site.path, version };

  // The visitor's page states (C14), kept in a cookie on the site's address:
  // which sections they see. None for nearly everyone, and then the page is
  // drawn and kept exactly as before, without loading @levuche/ui's state
  // rules at all.
  const cookie = request.headers.get('Cookie');
  const stateLink = !post && url.searchParams.has(STATE_QUERY);
  const stateTools =
    post || stateLink || hasStateCookie(cookie)
      ? await import('../../src/lib/page-states.ts')
      : null;
  const states = stateTools?.visitorStates(cookie) ?? [];

  // A link to ?state=name (or ?state=-name, the way back) turns a page state
  // on or off for this visitor, then goes on to the page without it. Only
  // states the site uses are kept. Never kept, and not a view: the page it
  // goes on to is.
  if (stateLink && stateTools) {
    const redirect = new Headers(
      headers(env, 'text/plain', {
        ...NO_CACHE,
        Location: stateTools.withoutStateLink(url),
        'X-Robots-Tag': 'noindex',
      })
    );
    // A HEAD (a link preview reading the address) changes nothing.
    if (!head) {
      const snapshot = await versionSnapshot(env.DB, live.siteId, version);
      const next = stateTools.followStateLink(
        url,
        states,
        stateTools.siteStates(snapshot?.pages ?? [])
      );
      if (next)
        redirect.append('Set-Cookie', stateTools.stateCookie(next, site.base));
    }
    return new Response(null, { status: 303, headers: redirect });
  }

  // The buy page (#190): decided each time, for this buyer alone.
  const buyId = buyBlockId(site.path);
  if (buyId !== null) {
    const [snapshot, policies] = await Promise.all([
      versionSnapshot(env.DB, live.siteId, version),
      pinnedPolicies(env.DB, live.siteId, version),
    ]);
    if (!snapshot) return missing('no-page');
    const { serveBuy } = await import('./buy.ts');
    const outcome = await serveBuy({
      request,
      url,
      env,
      site,
      siteId: live.siteId,
      version,
      snapshot,
      policies,
      blockId: buyId,
    });
    const buyHeaders = (type: string, extra: Record<string, string> = {}) => {
      const init = headers(env, type, {
        ...NO_CACHE,
        'X-Robots-Tag': 'noindex, nofollow',
        // No address of this page goes to another site, the checkout
        // included. Not no-referrer: then a browser posts the form with
        // Origin: null, and the same-origin check refuses the buyer.
        'Referrer-Policy': 'same-origin',
        ...extra,
      });
      init.set(
        'Content-Security-Policy',
        (init.get('Content-Security-Policy') ?? '').replace(
          "form-action 'self'",
          `form-action ${buyFormAction(
            env.CHECKOUT_HOSTS,
            // A free claim goes straight on to its order page.
            ownDomain ? new URL(buyersBase(site, env)).origin : undefined
          )}`
        )
      );
      return init;
    };
    if (outcome.kind === 'missing') return missing('no-page');
    if (outcome.kind === 'refused')
      return new Response(null, {
        status: outcome.status,
        headers: buyHeaders('text/plain'),
      });
    // What the buyer typed, kept in their own browser for the way back.
    const keeping = (init: Headers) => {
      for (const cookie of outcome.cookies ?? [])
        init.append('Set-Cookie', cookie);
      return init;
    };
    if (outcome.kind === 'pay')
      return new Response(null, {
        status: 303,
        headers: keeping(
          buyHeaders('text/plain', { Location: outcome.location })
        ),
      });
    return answer(
      await render.buy({
        site,
        snapshot,
        inApp,
        app,
        website,
        policies,
        look: await pageLook(snapshot, site),
        view: outcome.view,
        affiliate: live.badgeRef,
        madeWith: badge,
      }),
      outcome.status,
      keeping(buyHeaders('text/html; charset=utf-8'))
    );
  }

  // A form section's send (C7): checked, kept and passed on, then the page
  // again, drawn for this visitor alone and never kept.
  if (post) {
    const [snapshot, policies, pinnedSales] = await Promise.all([
      versionSnapshot(env.DB, live.siteId, version),
      pinnedPolicies(env.DB, live.siteId, version),
      versionSales(env.DB, live.siteId, version),
    ]);
    if (!snapshot) return missing('no-page');
    // Loaded only for a send: it reads @levuche/ui's checks, which a page
    // view never needs.
    const formId = formBlockId(url);
    const outcome = formId
      ? await (
          await import('./forms.ts')
        ).receiveForm({
          request,
          url,
          env,
          site,
          siteId: live.siteId,
          version,
          snapshot,
          blockId: formId,
          appUrl: app,
          later,
        })
      : await (
          await import('./unlock.ts')
        ).receiveUnlock({
          request,
          url,
          env,
          site,
          siteId: live.siteId,
          snapshot,
          blockId: unlockId!,
        });
    if (outcome.kind === 'refused')
      return new Response(null, {
        status: outcome.status,
        headers: headers(env, 'text/plain', NO_CACHE),
      });
    // A form that turns on a page state (C14) keeps it for this visitor.
    const sets =
      outcome.kind === 'sent' || outcome.kind === 'next'
        ? outcome.setsState
        : undefined;
    const nowStates =
      sets && stateTools ? stateTools.withFormState(states, sets) : states;
    const keep = (init: Headers) => {
      if (sets && stateTools)
        init.append('Set-Cookie', stateTools.stateCookie(nowStates, site.base));
      return init;
    };
    if (outcome.kind === 'sent')
      return new Response(null, {
        status: 303,
        headers: keep(
          headers(env, 'text/plain', {
            ...NO_CACHE,
            Location: outcome.location,
          })
        ),
      });
    const page = snapshot.pages.find((one) => one.path === site.path)!;
    const picture = await pagePicture(snapshot, site, page);
    return answer(
      await withPictureSizes(
        await render.page({
          site,
          page,
          snapshot,
          drawnAt: pageClock(page.blocks, Date.now())?.drawnAt,
          inApp,
          url: url.href,
          app,
          website,
          noindex: true,
          sharePicture: `${site.base}/${sharePicturePath(picture!.hash, picture!.card)}`,
          policies,
          form: outcome.state,
          refresh: outcome.kind === 'next' ? outcome.next : undefined,
          states: nowStates,
          sales: forSale(pinnedSales, site),
          affiliate: live.badgeRef,
          madeWith: badge,
          program,
          account:
            accounts && (pinnedSales.size > 0 || program)
              ? `${buyersBase(site, env)}/${ACCOUNT_PATH}`
              : null,
        }),
        app,
        env.DB
      ),
      outcome.kind === 'next' ? 200 : outcome.status,
      keep(
        headers(env, 'text/html; charset=utf-8', {
          ...NO_CACHE,
          'X-Robots-Tag': 'noindex',
        })
      )
    );
  }

  // A short link (#30): straight on to its target, with no page between.
  // Never kept, so a changed target works at once and each visit counts.
  const linkName = shortLinkName(site.path);
  if (linkName !== null) {
    const link = await shortLinkFor(env.DB, live.siteId, linkName);
    const target = link && shortLinkTarget(link);
    if (!link || !target) return missing('no-page');
    if (person)
      // Counted after the visitor is sent on, so they don't wait on the
      // write, and one that fails doesn't stop them. The total in D1 counts
      // every person, as it always has; only the point needs consent (#458).
      later(
        countClick(env.DB, link.id).catch((error) =>
          clickMissed(env.PAGE_STATS, live.siteId, linkName, error)
        )
      );
    if (counted)
      record(env.PAGE_STATS, 'click', request, visit, {
        by: 'redirect',
        link: {
          key: linkName,
          blockType: '',
          label: linkName,
          ...targetParts(target),
        },
      });
    return new Response(null, {
      status: 302,
      headers: headers(env, 'text/plain', {
        ...NO_CACHE,
        Location: target,
        'X-Robots-Tag': 'noindex',
      }),
    });
  }

  /**
   * A picture of the site's (its sharing picture, its icon), kept for good
   * once made, by `name`, which holds a hash of what it's made from. Null
   * when `make` gives none; nothing is kept then.
   */
  const keptPicture = async (
    name: string,
    make: () => Promise<{ bytes: ArrayBuffer; type: string } | null>
  ) => {
    const imageHeaders = (type: string) =>
      headers(env, type, {
        'Cache-Control': 'public, max-age=31536000, immutable',
        // Apps that show a link's picture fetch it from their own sites.
        'Cross-Origin-Resource-Policy': 'cross-origin',
        // Google must be free to read an icon to show it.
        ...(name.startsWith('icon/') ? {} : { 'X-Robots-Tag': 'noindex' }),
      });
    const key = new Request(
      `https://cache.levuche.invalid/${site.handle}/${name}?build=${env.BUILD_ID ?? 'dev'}`
    );
    const kept = await cache?.match(key);
    if (kept) {
      const found = imageHeaders(
        kept.headers.get('Content-Type') ?? 'image/png'
      );
      found.set('X-Levuche-Cache', 'hit');
      return new Response(head ? null : await kept.arrayBuffer(), {
        status: 200,
        headers: found,
      });
    }
    const made = await make();
    if (!made) return null;
    // Kept after the answer is sent, so the visitor doesn't wait on it.
    if (cache)
      later(
        cache
          .put(
            key,
            new Response(made.bytes.slice(0), {
              headers: {
                'Content-Type': made.type,
                'Cache-Control': 'public, max-age=31536000, immutable',
              },
            })
          )
          .catch(() => undefined)
      );
    const sent = imageHeaders(made.type);
    sent.set('X-Levuche-Cache', 'miss');
    return new Response(head ? null : made.bytes, {
      status: 200,
      headers: sent,
    });
  };

  // The sharing picture (#7): its address holds a hash of what it's drawn
  // from, so it's drawn once per data centre and kept for good. An old
  // address goes on to the current picture.
  const pictureHash = sharePictureHash(site.path);
  if (pictureHash !== null) {
    const snapshot = await versionSnapshot(env.DB, live.siteId, version);
    const picture =
      snapshot &&
      ((await pictureNamed(snapshot, site, pictureHash)) ??
        (await sitePicture(snapshot, site)));
    if (!picture) return missing('no-page');
    const path = sharePicturePath(picture.hash, picture.card);
    const at = `${site.base}/${path}`;
    if (path !== site.path)
      return new Response(null, {
        status: 302,
        headers: headers(env, 'text/plain', {
          Location: at,
          'Cache-Control': 'public, max-age=300',
        }),
      });
    // The creator's own picture is sent as a photo, cut to the size apps
    // show (C17); where it can't be read, the picture drawn from the
    // profile stands in.
    const sent = await keptPicture(`share/${picture.hash}`, async () => {
      if (picture.card.picture) {
        const own = await render.picture({
          src: picture.card.picture,
          ...SHARE_PICTURE,
          format: 'jpeg',
        });
        if (own) return own;
      }
      const drawn = { ...picture.card };
      delete drawn.picture;
      return {
        bytes: await render.share({ card: drawn }),
        type: 'image/png',
      };
    });
    return sent!;
  }

  // The creator's site icon (C17), cut to a square PNG, at an address that
  // holds a hash of it, so a new icon is fetched again. Where it can't be
  // cut, the picture itself is sent on.
  const iconAt = siteIconHash(site.path);
  if (iconAt !== null) {
    const snapshot = await versionSnapshot(env.DB, live.siteId, version);
    const icon = snapshot && (await siteIcon(snapshot));
    if (!icon) return missing('no-page');
    const path = siteIconPath(icon.hash);
    if (path !== site.path)
      return new Response(null, {
        status: 302,
        headers: headers(env, 'text/plain', {
          Location: `${site.base}/${path}`,
          'Cache-Control': 'public, max-age=300',
        }),
      });
    const cut = await keptPicture(`icon/${icon.hash}`, () =>
      render.picture({
        src: icon.src,
        width: SITE_ICON_SIDE,
        height: SITE_ICON_SIDE,
        format: 'png',
      })
    );
    return (
      cut ??
      new Response(null, {
        status: 302,
        headers: headers(env, 'text/plain', {
          Location: icon.src,
          'Cache-Control': 'public, max-age=300',
        }),
      })
    );
  }

  // Each version is drawn once per data centre and browser kind, then kept:
  // a publish or a rollback changes the version, so the old copy is never
  // asked for again. Hiding the site from search gets its own copy, so does
  // hiding the badge (#8), which also applies at once, and so does a visitor from a country where link pings are off (D9).
  // The owner's affiliate code on the badge is the page's own state too,
  // the same for every visitor: a new code gets a new copy.
  // A visitor with page states (C14) gets the copy drawn for those states,
  // which is theirs alone: never kept by anyone between them and the site.
  const noPings = pingOff(env.STATS_PING_OFF, countryOf(request));
  // A visit from an ad to one of Levuche's own pages (AD_TAGS_SITES) gets a
  // copy whose links to Levuche carry the ad's tags: drawn from the kept
  // copy for this visitor alone, never kept and never answered with a 304.
  const carried = carriedAdTags(env.AD_TAGS_SITES, site.handle, url);
  // A visit through a page's own affiliate (`?ref=`, app#1024) gets the same:
  // the code on this site's own links, up to the buy page.
  const ref = visitRef(env, url);
  const forVisitor = carried !== null || ref !== null;
  // Its page and terms: what the program says now, so never kept as a
  // version's copy. A creator's own page or policy at the address wins.
  if (
    program &&
    (site.path === PROGRAM_PATH || site.path === PROGRAM_TERMS_PATH)
  ) {
    const [snapshot, policies] = await Promise.all([
      versionSnapshot(env.DB, live.siteId, version),
      pinnedPolicies(env.DB, live.siteId, version),
    ]);
    const own =
      snapshot?.pages.some((one) => one.path === site.path) ||
      policies.some((one) => one.slug === site.path);
    if (snapshot && !own) {
      const onTerms = site.path === PROGRAM_TERMS_PATH;
      const terms = onTerms ? await serveFanTerms(env) : null;
      const outcome = onTerms ? null : await servePrograms(env, live.siteId);
      if (onTerms ? !terms : outcome?.kind !== 'programs')
        return missing('no-page');
      const programs = outcome?.kind === 'programs' ? outcome.programs : null;
      const busy = onTerms ? terms === 'busy' : programs === null;
      const picture = await sitePicture(snapshot, site);
      const html = await render.program({
        site,
        snapshot,
        inApp,
        app,
        website,
        noindex: hidden || busy,
        sharePicture: picture
          ? `${site.base}/${sharePicturePath(picture.hash, picture.card)}`
          : null,
        policies,
        look: await pageLook(snapshot, site),
        badge,
        madeWith: badge,
        affiliate,
        program,
        account: accounts ? `${buyersBase(site, env)}/${ACCOUNT_PATH}` : null,
        programs,
        joinHref: (id) => `${app}${joinProgramPath(id)}`,
        termsHref:
          outcome?.kind === 'programs' && outcome.terms
            ? `${site.base}/${PROGRAM_TERMS_PATH}`
            : null,
        terms: terms && terms !== 'busy' ? terms : undefined,
      });
      return answer(
        ref ? carryRef(html, ref, site.base) : html,
        busy ? 503 : 200,
        headers(env, 'text/html; charset=utf-8', {
          ...NO_CACHE,
          Vary: 'User-Agent',
          ...(hidden || busy ? { 'X-Robots-Tag': 'noindex' } : {}),
          ...(busy ? { 'Retry-After': '60' } : {}),
        })
      );
    }
  }
  const carry = (body: string) => {
    const tagged = carried
      ? carryAdTags(body, {
          tags: carried,
          hosts: levucheHosts(app, website),
          path: site.path,
        })
      : body;
    return withTools(
      ref ? carryRef(tagged, ref, site.base) : tagged,
      tools,
      site.base
    );
  };
  // What a live section shows changed since the version went out (#253):
  // the copies drawn before that aren't this page any more.
  const readTag = live.liveReadAt ? `${Date.parse(live.liveReadAt)}` : '';
  const stateTag = states.length ? `-s${[...states].sort().join('.')}` : '';
  const toolTag = tools.length ? toolsTag(tools) : '';
  // The email tools its sign-ups go to, told under its Privacy policy, which
  // is never Home.
  const emailTools = site.path ? live.emailTools : [];
  const mailTag = emailTools.join('.');
  const etag = `W/"v${version}-${inApp ?? 'web'}-${hidden ? 'h' : 'i'}${badge ? '' : '-nb'}${affiliate ? `-r${affiliate}` : ''}${searchConsoleCode ? `-g${searchConsoleCode}` : ''}${program ? '-ap' : ''}${accounts ? '-ba' : ''}${noPings ? '-np' : ''}${readTag ? `-l${readTag}` : ''}${toolTag ? `-t${toolTag}` : ''}${mailTag ? `-m${mailTag}` : ''}-${env.BUILD_ID ?? 'dev'}${stateTag}"`;
  const pageHeaders = headers(env, 'text/html; charset=utf-8', {
    'Cache-Control': forVisitor
      ? 'private, no-store'
      : states.length
        ? 'private, max-age=0, must-revalidate'
        : 'public, max-age=0, must-revalidate',
    ...(forVisitor ? {} : { ETag: etag }),
    Vary: states.length ? 'User-Agent, Cookie' : 'User-Agent',
  });
  const openFor = (init: Headers) => {
    if (tools.length)
      init.set(
        'Content-Security-Policy',
        toolsPolicyHeader(
          init.get('Content-Security-Policy') ?? '',
          tools,
          site.base
        )
      );
    return init;
  };

  // What runs on the site and what it does, in its own look: written by
  // Levuche from the tools that are on, so it's there however the owner's
  // Privacy policy stands. Its address is Levuche's own (`levuche/`), which
  // no creator's page can have.
  if (tools.length && site.path === TOOLS_PAGE) {
    const [snapshot, policies] = await Promise.all([
      versionSnapshot(env.DB, live.siteId, version),
      pinnedPolicies(env.DB, live.siteId, version),
    ]);
    if (!snapshot) return missing('no-page');
    const drawIt = (title: string) =>
      render.policy({
        site,
        policy: toolsPage(tools, title),
        snapshot,
        inApp,
        app,
        website,
        noindex: true,
        sharePicture: null,
        policies,
        look: undefined,
        badge,
        madeWith: badge,
        affiliate,
        program,
        account: null,
      });
    const first = await drawIt(TOOLS_POLICY_TITLE);
    // Its title is in the page's language, which the drawn page names.
    const title = toolsPageTitle(first);
    return answer(
      withTools(
        title === TOOLS_POLICY_TITLE ? first : await drawIt(title),
        tools,
        site.base,
        { manage: true }
      ),
      200,
      openFor(
        headers(env, 'text/html; charset=utf-8', {
          ...NO_CACHE,
          'X-Robots-Tag': 'noindex',
        })
      )
    );
  }
  openFor(pageHeaders);

  if (site.path === 'sitemap.xml') {
    if (noindex || hidden) return missing('no-page');
    const [pages, policies] = await Promise.all([
      datedPages(env.DB, live.siteId, version),
      pinnedPolicies(env.DB, live.siteId, version),
    ]);
    const policyPages = policies.map((one) => ({
      path: one.slug,
      hidden: false,
      changed: one.publishedAt,
    }));
    return answer(
      sitemapXml(site.base, [
        ...pages,
        ...policyPages,
        ...(program &&
        !policies.some((one) => one.slug === PROGRAM_PATH) &&
        !pages.some((one) => one.path === PROGRAM_PATH)
          ? [{ path: PROGRAM_PATH, hidden: false }]
          : []),
      ]),
      200,
      headers(env, 'application/xml; charset=utf-8', {
        'Cache-Control': 'public, max-age=300',
      })
    );
  }

  // A page just after its form was sent (C7) shows the thank-you: drawn
  // for this visitor alone, never kept, and not counted again.
  const sentForm = formBlockId(url, SENT_QUERY);
  const fresh = sentForm !== null;

  // The browser's copy of this version is still good: a view all the same.
  if (!fresh && !forVisitor && request.headers.get('If-None-Match') === etag) {
    if (counted) record(env.PAGE_STATS, 'view', request, visit);
    return new Response(null, { status: 304, headers: pageHeaders });
  }

  // The data centre keeps one copy for each set of states the site uses;
  // a name it doesn't use draws nothing different, so it gets no copy.
  const keptStates = states.length
    ? await versionSnapshot(env.DB, live.siteId, version).then((snapshot) =>
        stateTools!
          .siteStates(snapshot?.pages ?? [])
          .filter((name) => states.includes(name))
      )
    : [];
  const key = new Request(
    `https://cache.levuche.invalid/${site.handle}/v${version}/${site.path}?b=${inApp ?? 'web'}&h=${hidden ? 1 : 0}${badge ? '' : '&nb=1'}${affiliate ? `&r=${affiliate}` : ''}${searchConsoleCode ? `&g=${searchConsoleCode}` : ''}${program ? '&ap=1' : ''}${accounts ? '&ba=1' : ''}${noPings ? '&np=1' : ''}${readTag ? `&l=${readTag}` : ''}${toolTag ? `&t=${toolTag}` : ''}${mailTag ? `&m=${mailTag}` : ''}&build=${env.BUILD_ID ?? 'dev'}&base=${encodeURIComponent(site.base)}${keptStates.length ? `&s=${keptStates.sort().join('.')}` : ''}`
  );
  const held = fresh ? undefined : await cache?.match(key);
  // A page with a clock is kept only until the clock needs it drawn again
  // (page-clock.ts), and each visitor's says how old it is. So a browser
  // never keeps one: its copy would be that much behind.
  const timed = held ? keptClock(held) : null;
  const kept = timed && timed.until <= Date.now() ? undefined : held;
  const neverKept = () => {
    pageHeaders.delete('ETag');
    pageHeaders.set('Cache-Control', 'private, no-store');
  };
  if (kept) {
    if (timed) neverKept();
    const robots = kept.headers.get('X-Robots-Tag');
    if (robots && !noindex) pageHeaders.set('X-Robots-Tag', robots);
    pageHeaders.set('X-Levuche-Cache', 'hit');
    if (counted) record(env.PAGE_STATS, 'view', request, visit);
    return answer(
      carry(withPageAge(await kept.text(), timed, Date.now())),
      kept.status,
      pageHeaders
    );
  }

  const drawn = await draw(env, render, site, live.siteId, version, {
    inApp,
    url: url.href,
    app,
    website,
    hidden,
    badge,
    affiliate,
    searchConsoleCode,
    program,
    accounts,
    pings: !noPings,
    sentForm,
    states: keptStates,
    liveReadAt: live.liveReadAt,
    tools,
    emailTools,
  });
  if (!drawn) return missing('no-page');
  if ('moved' in drawn)
    return new Response(null, {
      status: 301,
      headers: headers(env, 'text/plain', {
        // To Home when the page is the site's Home now.
        Location: drawn.moved ? `${site.base}/${drawn.moved}` : site.base,
        'Cache-Control': 'public, max-age=300',
      }),
    });
  const { html, unlisted } = drawn;
  // The answer to a form: for them alone, so no tool runs on it.
  if (fresh)
    return answer(
      html,
      200,
      headers(env, 'text/html; charset=utf-8', {
        ...NO_CACHE,
        'X-Robots-Tag': 'noindex',
      })
    );
  // The page's copy and its link table are kept after the answer is sent,
  // so the visitor doesn't wait on them. A link's ping only comes once the
  // page is showing, by which time the table is there. A plain copy is
  // also kept as the page's last copy, for when the database is out of
  // reach.
  const copy = () =>
    new Response(html, {
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'public, max-age=86400',
        ...(unlisted ? { 'X-Robots-Tag': 'noindex' } : {}),
        ...clockHeaders(drawn.clock),
      },
    });
  if (drawn.clock) neverKept();
  if (cache)
    later(
      Promise.all([
        keepLinks(
          cache,
          site,
          version,
          drawn.links,
          env.BUILD_ID ?? 'dev',
          keptStates.length > 0
        ),
        cache.put(key, copy()).catch(() => undefined),
        keptStates.length
          ? undefined
          : cache
              .put(
                lastKey(site, inApp ?? 'web', noPings, env.BUILD_ID ?? 'dev'),
                copy()
              )
              .catch(() => undefined),
      ])
    );
  if (unlisted && !noindex) pageHeaders.set('X-Robots-Tag', 'noindex');
  pageHeaders.set('X-Levuche-Cache', 'miss');
  if (counted) record(env.PAGE_STATS, 'view', request, visit);
  return answer(carry(html), 200, pageHeaders);
}

/** The page about a site's tools, as a policy the renderer draws. */
const toolsPage = (
  tools: readonly ToolOn[],
  title = TOOLS_POLICY_TITLE
): ShownPolicy => ({
  policyId: TOOLS_PAGE,
  kind: 'other',
  title,
  description: '',
  slug: TOOLS_PAGE,
  body: toolsPolicy(tools),
  number: 1,
  publishedAt: null,
});

/**
 * The owner's Privacy policy with what Levuche knows runs on the page or
 * gets its sign-ups, whether or not they remembered to write it. It goes
 * under their own words, which stay as they are.
 */
function withAdded(
  policy: ShownPolicy,
  {
    tools = [],
    emailTools = [],
  }: { tools?: readonly ToolOn[]; emailTools?: readonly EmailToolId[] }
): ShownPolicy {
  if (policy.kind !== 'privacy') return policy;
  const added = [
    ...(emailTools.length ? [emailToolsPolicy(emailTools)] : []),
    ...(tools.length
      ? [`## ${TOOLS_POLICY_TITLE}\n\n${toolsPolicy(tools, '###')}`]
      : []),
  ];
  return added.length
    ? { ...policy, body: [policy.body, ...added].join('\n\n') }
    : policy;
}

/**
 * A page's draft with its tools running, so its owner can try them before
 * the page has a domain or is bought. Its link (`TEST_QUERY`) is swapped for
 * a cookie at once, so no tool ever sees the code. Nothing is sent, sold,
 * counted, kept or listed here. Null for everyone without the link.
 */
async function serveToolTest(
  env: SitesEnv,
  render: Renderer,
  request: Request,
  url: URL,
  site: Located,
  how: { inApp: InApp; app: string; website: string; onPathHost: boolean }
): Promise<Response | null> {
  const given = url.searchParams.get(TEST_QUERY);
  const cookie = request.headers.get('Cookie');
  const kept = new RegExp(
    `(?:^|;\\s*)${TEST_COOKIE}=([0-9a-z]{32})(?:;|$)`
  ).exec(cookie ?? '')?.[1];
  const code = given ?? kept;
  if (!code) return null;
  // Its own address as the browser has it: the script loads from there.
  const base = how.onPathHost ? `${url.origin}/${site.handle}` : site.base;
  const keep = (value: string, seconds: number) =>
    [
      `${TEST_COOKIE}=${value}`,
      `Path=${new URL(base).pathname}`,
      `Max-Age=${seconds}`,
      ...(url.protocol === 'https:' ? ['Secure'] : []),
      'HttpOnly',
      'SameSite=Lax',
    ].join('; ');
  const init = (type: string, tools: readonly ToolOn[] = []) => {
    const all = headers(env, type, {
      ...NO_CACHE,
      'X-Robots-Tag': 'noindex, nofollow, noarchive, nosnippet',
    });
    all.set(
      'Content-Security-Policy',
      toolsPolicyHeader(
        (all.get('Content-Security-Policy') ?? '').replace(
          "form-action 'self'",
          "form-action 'none'"
        ),
        tools,
        base
      )
    );
    return all;
  };
  // The strip's "Leave the test page": back to the page as visitors see it.
  if (given === 'end') {
    const out = init('text/plain');
    out.set('Location', `${base}/`);
    out.set('Set-Cookie', keep('', 0));
    return new Response(null, { status: 303, headers: out });
  }
  const { toolTestByCode } = await import('../../src/lib/db.ts');
  const found = await toolTestByCode(env.DB, site.handle, code);
  if (!found) {
    const gone = init('text/html; charset=utf-8');
    // Once: the next visit is an ordinary one.
    gone.set('Set-Cookie', keep('', 0));
    return new Response(
      await render.missing({
        why: 'test-ended',
        site,
        inApp: how.inApp,
        url: base,
        app: how.app,
        website: how.website,
        price: null,
      }),
      { status: MISSING_STATUS['test-ended'], headers: gone }
    );
  }
  if (given) {
    const next = new URL(url);
    next.searchParams.delete(TEST_QUERY);
    const on = init('text/plain');
    on.set('Location', next.href);
    const left = Math.ceil((Date.parse(found.endsAt) - Date.now()) / 1000);
    on.set('Set-Cookie', keep(code, left));
    return new Response(null, { status: 303, headers: on });
  }
  if (site.path === TOOLS_SCRIPT)
    return new Response(toolsScript(), {
      headers: init('text/javascript; charset=utf-8'),
    });
  const drawn = await drawPreview(
    env,
    render,
    { handle: site.handle, code, path: site.path, base },
    { ...how, url, cookie, test: found }
  );
  if ('goOn' in drawn) {
    const on = init('text/plain');
    on.set('Location', drawn.goOn);
    if (drawn.setCookie) on.set('Set-Cookie', drawn.setCookie);
    return new Response(null, { status: 303, headers: on });
  }
  return new Response(
    drawn.status === 200
      ? withTools(drawn.html, found.tools, base, {
          manage: site.path === TOOLS_PAGE,
          test: timeLeft(found.endsAt),
        })
      : drawn.html,
    {
      status: drawn.status,
      headers: init('text/html; charset=utf-8', found.tools),
    }
  );
}

/**
 * A version's page or written policy, drawn, with a ping on each link in a
 * section or the footer (#457) unless `pings` is false, and the table of
 * what each link's key is. `moved` names a policy's new address; null is
 * no such page.
 */
async function draw(
  env: SitesEnv,
  render: Renderer,
  site: Located,
  siteId: string,
  version: number,
  how: {
    inApp: InApp;
    url: string;
    app: string;
    website: string;
    hidden: boolean;
    /** Draw the "Get your own page" badge (#8) and "Made with Levuche" (#659). */
    badge: boolean;
    /** The page owner's affiliate code, for the badge and "Made with Levuche". */
    affiliate?: string | null;
    /** Google Search Console's code, for Home. */
    searchConsoleCode?: string | null;
    /** Where the page's own affiliate program is, for the footer. */
    program?: string | null;
    /** Buyers can sign in here (#381): the footer of a page that sells says so. */
    accounts?: boolean;
    pings: boolean;
    /** The form section just sent (C7): its thank-you is drawn. */
    sentForm?: string | null;
    /** The visitor's page states (C14). */
    states?: readonly string[];
    /** When a live section on the site last changed by itself (#253). */
    liveReadAt?: string | null;
    /** The tools on the page's own domain, told under its Privacy policy. */
    tools?: readonly ToolOn[];
    /** The email tools its sign-ups go to, told there too. */
    emailTools?: readonly EmailToolId[];
  }
): Promise<
  | {
      html: string;
      unlisted: boolean;
      page: boolean;
      links: LinkTable;
      clock: PageClock | null;
    }
  | { moved: string }
  | null
> {
  const [published, policies, pinnedSales] = await Promise.all([
    versionSnapshot(env.DB, siteId, version),
    pinnedPolicies(env.DB, siteId, version),
    versionSales(env.DB, siteId, version),
  ]);
  if (!published) return null;
  // Loaded only for a site with something newer to show (#253): it reads
  // @levuche/ui's checks, which other page views never need.
  const snapshot = how.liveReadAt
    ? await (
        await import('../../src/lib/live-refresh.ts')
      ).withLiveReads(env.DB, siteId, published)
    : published;
  const page = snapshot.pages.find((one) => one.path === site.path);
  const sales = forSale(pinnedSales, site);
  // A page's address comes first; a policy can't take one (#10).
  const policy = page
    ? undefined
    : policies.find((one) => site.path && one.slug === site.path);
  if (!page && !policy) {
    // A page or policy whose address changed keeps its old one, sending
    // visitors on.
    const moved = site.path
      ? ((await movedPage(env.DB, siteId, snapshot.pages, site.path)) ??
        (await movedPolicy(env.DB, siteId, version, site.path)))
      : null;
    return moved === null ? null : { moved };
  }

  const [picture, look] = await Promise.all([
    pagePicture(snapshot, site, page),
    pageLook(snapshot, site),
  ]);
  const unlisted = (page?.hidden ?? false) || how.hidden;
  const sharePicture = `${site.base}/${sharePicturePath(picture!.hash, picture!.card)}`;
  const common = {
    site,
    snapshot,
    inApp: how.inApp,
    app: how.app,
    website: how.website,
    noindex: unlisted,
    sharePicture,
    policies,
    look,
    badge: how.badge,
    madeWith: how.badge,
    affiliate: how.affiliate ?? null,
    program: how.program ?? null,
    account:
      how.accounts && (pinnedSales.size > 0 || how.program)
        ? `${buyersBase(site, env)}/${ACCOUNT_PATH}`
        : null,
  };
  const sentForm = how.sentForm ?? null;
  const clock = page ? pageClock(page.blocks, Date.now()) : null;
  const drawn = page
    ? await render.page({
        ...common,
        page,
        drawnAt: clock?.drawnAt,
        url: how.url,
        searchConsoleCode: how.searchConsoleCode ?? null,
        noindex: unlisted || sentForm !== null,
        form: sentForm
          ? {
              blockId: sentForm,
              status: 'sent',
              // Whether a newsletter sign-up was asked to confirm (#279).
              confirm: await asksToConfirm({ ...env }, siteId, snapshot.legal),
            }
          : null,
        states: how.states ?? [],
        sales,
      })
    : await render.policy({
        ...common,
        policy: withAdded(policy!, how),
      });
  // Uploaded pictures get their size and smaller copies (pictures.ts).
  const sized = page ? await withPictureSizes(drawn, how.app, env.DB) : drawn;
  const blockTypes: Record<string, string> = page
    ? Object.fromEntries(page.blocks.map((block) => [block.id, block.type]))
    : { policy: 'policy' };
  const { html, links } = addPings(sized, {
    version,
    base: site.base,
    buyers: buyersBase(site, env),
    blockTypes,
    pings: how.pings,
  });
  return { html, unlisted, page: Boolean(page), links, clock };
}

/**
 * A preview link's page (preview.ts): the draft's page or written policy
 * at that path, each policy at its newest version, a draft marked as one,
 * with the "Preview only" badge and nothing sold, sent, counted or pinged.
 * An ended link, or one for a page that's paused, deleted or another
 * team's now, says the preview has ended and shows nothing of the page.
 *
 * Page states (C14) work as on the live page: a link to `?state=name`
 * answers with where to go on to (`goOn`) and the cookie that keeps the
 * state, for this link's own address and no longer than the link works.
 */
async function drawPreview(
  env: SitesEnv,
  render: Renderer,
  at: PreviewAt,
  how: {
    inApp: InApp;
    app: string;
    website: string;
    /** The address asked for, with its `?state=` when it has one. */
    url: URL;
    cookie: string | null;
    /** A tools test link's page, already found (serveToolTest). */
    test?: PreviewFound & { kind: 'open'; tools: ToolOn[] };
  }
): Promise<
  { html: string; status: number } | { goOn: string; setCookie: string | null }
> {
  const site: Located = { handle: at.handle, path: at.path, base: at.base };
  const url = at.path ? `${at.base}/${at.path}` : at.base;
  const missing = async (why: Missing) => ({
    html: await render.missing({
      why,
      site,
      inApp: how.inApp,
      url,
      app: how.app,
      website: how.website,
      price: null,
    }),
    status: MISSING_STATUS[why],
  });
  const now = new Date();
  const found =
    how.test ??
    (await import('../../src/lib/db.ts').then(({ previewByCode }) =>
      previewByCode(env.DB, at.handle, at.code, now)
    ));
  if (!found) return missing('none');
  if (found.kind === 'ended') return missing('preview-ended');
  // A preview link is for anyone who has it: no members-only section.
  const snapshot = publicSnapshot(found.draft);
  const stateLink = how.url.searchParams.has(STATE_QUERY);
  const stateTools =
    stateLink || hasStateCookie(how.cookie)
      ? await import('../../src/lib/page-states.ts')
      : null;
  const used = stateTools?.siteStates(snapshot.pages) ?? [];
  const kept = stateTools?.visitorStates(how.cookie) ?? [];
  if (stateLink && stateTools) {
    const next = stateTools.followStateLink(how.url, kept, used);
    const left = Math.ceil((Date.parse(found.endsAt) - now.getTime()) / 1000);
    return {
      goOn: stateTools.withoutStateLink(how.url),
      setCookie: next && stateTools.stateCookie(next, at.base, left),
    };
  }
  const states = kept.filter((name) => used.includes(name));
  const policies = await newestPolicies(env.DB, found.siteId);
  const page = snapshot.pages.find((one) => one.path === at.path);
  const tools = how.test?.tools ?? [];
  const policy = page
    ? undefined
    : tools.length && at.path === TOOLS_PAGE
      ? toolsPage(tools)
      : policies.find((one) => at.path && one.slug === at.path);
  if (!page && !policy) return missing('no-page');
  const domain = (env.SITES_DOMAIN || 'levuche.page').toLowerCase();
  const pathHost = env.SITES_PATH_HOST?.toLowerCase();
  const preview: PreviewBadge = {
    endsAt: found.endsAt,
    now,
    address: pathHost ? `${pathHost}/${at.handle}` : `${at.handle}.${domain}`,
    ...(states.length
      ? {
          startOver: `?${STATE_QUERY}=${states.map((name) => `-${name}`).join(',')}`,
        }
      : {}),
  };
  const common = {
    site,
    snapshot,
    inApp: how.inApp,
    app: how.app,
    website: how.website,
    noindex: true,
    // Nothing for a chat app to unfurl: the page isn't out yet.
    sharePicture: null,
    policies,
    look: await pageLook(snapshot, site),
    badge: false,
    // As the live page will show it.
    madeWith: found.showBadge,
    // A test page says what it is at its top (withTools).
    preview: how.test ? undefined : preview,
  };
  const html = page
    ? await withPictureSizes(
        await render.page({
          ...common,
          page,
          url,
          states,
          sales: {},
          drawnAt: pageClock(page.blocks, Date.now())?.drawnAt,
        }),
        how.app,
        env.DB
      )
    : await render.policy({ ...common, policy: withAdded(policy!, { tools }) });
  return { html, status: 200 };
}

/**
 * A page of a permanent showcase's draft (owner, 9 Dec 2026): an example
 * the Levuche team keeps, shown at its own address with the "Example page"
 * badge in place of "Get your own page", never indexed, counted or
 * pinged. The sections a showcase leaves out stay out (forms, Save contact,
 * message buttons), and selling sections aren't drawn (no sales).
 */
async function drawExample(
  env: SitesEnv,
  render: Renderer,
  site: Located,
  siteId: string,
  how: { inApp: InApp; url: string; app: string; website: string }
): Promise<string | null> {
  const { readDraft } = await import('../../src/lib/db.ts');
  const draft = await readDraft(env.DB, siteId);
  if (!draft) return null;
  const snapshot = {
    ...draft,
    pages: draft.pages.map((one) => ({
      ...one,
      blocks: one.blocks.filter((block) => !leftOutOfShowcase(block.type)),
    })),
  };
  const page = snapshot.pages.find((one) => one.path === site.path);
  if (!page) return null;
  const [picture, look] = await Promise.all([
    pagePicture(snapshot, site, page),
    pageLook(snapshot, site),
  ]);
  const drawn = await render.page({
    site,
    page,
    snapshot,
    drawnAt: pageClock(page.blocks, Date.now())?.drawnAt,
    inApp: how.inApp,
    url: how.url,
    app: how.app,
    website: how.website,
    noindex: true,
    sharePicture: `${site.base}/${sharePicturePath(picture!.hash, picture!.card)}`,
    policies: [],
    look,
    sales: {},
    badge: false,
    example: true,
  });
  return withPictureSizes(drawn, how.app, env.DB);
}

/**
 * A version's selling sections on sale (#190): the price each one's Put on
 * sale press confirmed, and a link to its buy page.
 */
const forSale = (
  pinned: Awaited<ReturnType<typeof versionSales>>,
  site: Located
): Record<string, ForSale> =>
  Object.fromEntries(
    [...pinned].map(([blockId, sale]): [string, ForSale] => [
      blockId,
      {
        amount: sale.amount,
        currency: sale.currency,
        buyHref: buyPath(site.base, blockId),
        ...(sale.priceMode === 'pwyw'
          ? {
              priceMode: 'pwyw' as const,
              minimum: sale.minimum ?? null,
              maximum: sale.maximum ?? null,
            }
          : {}),
        ...(sale.choices ? { choices: sale.choices } : {}),
        // A call's length, as its press confirmed it (#369).
        ...(sale.minutes ? { minutes: sale.minutes } : {}),
        ...pinnedService(sale),
        ...pinnedMembership(sale),
      },
    ])
  );

/**
 * Where a page's last copy is kept, whatever its version: what answers
 * while the database is out of reach. Kept by the page's address alone,
 * since nothing says then whose page an own domain is (`_last` is no
 * handle, so it's never a page's own key).
 */
const lastKey = (
  site: Located,
  browser: string,
  noPings: boolean,
  build: string
) =>
  new Request(
    `https://cache.levuche.invalid/_last/${site.path}?b=${browser}${noPings ? '&np=1' : ''}&build=${build}&base=${encodeURIComponent(site.base)}`
  );

/** Where a version's link table for one page is kept, beside the page. */
const linksKey = (site: Located, version: number, path: string, build = '') =>
  new Request(
    `https://cache.levuche.invalid/${site.handle}/v${version}/${path}?links=1&build=${build}`
  );

async function keepLinks(
  cache: Cache | undefined,
  site: Located,
  version: number,
  links: LinkTable,
  build?: string,
  merge = false
) {
  const key = linksKey(site, version, site.path, build);
  // A copy drawn for page states (C14) can show sections the plain copy
  // hides: its keys join the table rather than replace it.
  const before =
    merge && cache
      ? ((await cache
          .match(key)
          .then((kept) => kept?.json())
          .catch(() => null)) as LinkTable | null)
      : null;
  await cache
    ?.put(
      key,
      new Response(JSON.stringify({ ...before, ...links }), {
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': 'public, max-age=86400',
        },
      })
    )
    .catch(() => undefined);
}

/** A ping's address: `…/_c/<version>/<key>` at the end of the path. */
const PING_ADDRESS = /\/_c\/(\d{1,9})\/([^/?#]+)$/;
const isPingAddress = (address: string) =>
  PING_ADDRESS.test(new URL(address).pathname);

/** Nothing to say, never kept: every ping gets this, counted or not. */
const pinged = (env: SitesEnv) =>
  new Response(null, {
    status: 204,
    headers: headers(env, 'text/plain', {
      ...NO_CACHE,
      'X-Robots-Tag': 'noindex',
    }),
  });

/**
 * `POST /_c/<version>/<key>`, a link's ping (#457). Counted only when the
 * body is PING, Ping-From is a page on the same host, the site is live,
 * the key is in that version's link table, and the visitor counts (a
 * person, not opted out, not from a country where pings are off). On a
 * creator's own domain (`own`, the host's row) the page is the one that
 * domain shows, and only while it shows it. The answer is always 204 with
 * no-store: never an error page or a redirect.
 */
async function countPing(
  request: Request,
  env: SitesEnv,
  render: Renderer,
  own: OwnDomain | null,
  cache?: Cache
): Promise<Response> {
  try {
    const url = new URL(request.url);
    const match = PING_ADDRESS.exec(url.pathname);
    const target = match && pingTarget(`_c/${match[1]}/${match[2]}`);
    if (!target) return pinged(env);
    if (!isCounted(request)) return pinged(env);
    if (pingOff(env.STATS_PING_OFF, countryOf(request))) return pinged(env);
    const length = Number(request.headers.get('Content-Length') ?? '0');
    if (length > 64) return pinged(env);
    if ((await request.text()).trim() !== 'PING') return pinged(env);
    let from: URL;
    try {
      from = new URL(request.headers.get('Ping-From') ?? '');
    } catch {
      return pinged(env);
    }
    if (from.host !== url.host) return pinged(env);
    const pageAt = (at: URL) =>
      isOurHost(at, env) ? locate(at, env) : shownAtDomain(at, own);
    const site = pageAt(from);
    const here = pageAt(url);
    if (!site || !here || site.handle !== here.handle) return pinged(env);
    const state = await findSite(env.DB, site.handle);
    if (
      state.kind !== 'site' ||
      state.status !== 'live' ||
      state.liveVersion === null ||
      target.version > state.liveVersion
    )
      return pinged(env);

    const build = env.BUILD_ID ?? 'dev';
    const kept = await cache?.match(
      linksKey(site, target.version, site.path, build)
    );
    let links: LinkTable | null = kept
      ? ((await kept.json().catch(() => null)) as LinkTable | null)
      : null;
    if (!links) {
      // An older version, or a data centre that hasn't drawn it: draw it.
      const drawn = await draw(
        env,
        render,
        site,
        state.siteId,
        target.version,
        {
          inApp: null,
          url: from.href,
          app: appUrl(env),
          website: websiteUrl(env),
          hidden: state.hideFromSearch,
          // With the badge and "Made with Levuche", so a press on either has a
          // key in the table (#8, #659).
          badge: true,
          liveReadAt: state.liveReadAt,
          pings: true,
        }
      );
      if (!drawn || 'moved' in drawn) return pinged(env);
      links = drawn.links;
      await keepLinks(cache, site, target.version, links, build);
    }
    const entry = Object.hasOwn(links, target.key) ? links[target.key] : null;
    if (!entry) return pinged(env);
    record(
      env.PAGE_STATS,
      'link',
      request,
      { siteId: state.siteId, path: site.path, version: target.version },
      {
        by: 'ping',
        source: NO_SOURCE,
        link: { key: target.key, ...entry },
      }
    );
  } catch (error) {
    console.error('A link press was not counted', error);
  }
  return pinged(env);
}
