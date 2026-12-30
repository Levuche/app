// The HTML of a creator site's pages (#23): the published page, drawn with
// the same blocks and frame as the editor's preview and the private preview
// link, and the pages a visitor sees when there's nothing to show. Static
// HTML: no scripts run on a creator site.
import { renderToStaticMarkup } from 'react-dom/server.edge';
import type { PageLayouts } from '@levuche/ui';
import type { ReactNode } from 'react';
import { CreatorPage } from '../../src/components/creator-page';
import {
  pageBlocks,
  pageOverlaySheets,
} from '../../src/components/page-blocks';
import {
  colorScheme,
  designTheme,
  pageFontPreloads,
  pageDirection,
  pageLanguage,
  pageRootStyle,
  readDesign,
  type PageDesign,
} from '../../src/lib/design';
import { pageTheme } from '../../src/lib/page-fonts';
import { wordsForPage } from '../../src/lib/page-words';
import { visitorWords } from '../../src/lib/visitor-words';
import {
  ACCESS_PATH,
  ACCOUNT_PATH,
  BUYER_ACCOUNT_WORDS,
  BuyerAccountView,
} from '../../src/components/page-account-view';
import {
  MEMBER_WORDS,
  MembersPageView,
} from '../../src/components/page-members-view';
import { SiteFooter } from '../../src/components/site-footer';
import { PageBadge } from '../../src/components/page-badge';
import {
  LevucheLogoMark,
  logoClasses,
} from '../../src/components/levuche-logo';
import { PolicyView } from '../../src/components/policy-view';
import {
  PROGRAM_PATH,
  PROGRAM_TERMS_PATH,
  PROGRAM_WORDS,
  ProgramView,
} from '../../src/components/program-view';
import { BuyView } from '../../src/components/buy-view';
import { OrderView } from '../../src/components/order-view';
import { legalLinks } from '../../src/lib/legal';
import { ownHref, withOwnBase } from '../../src/lib/own-links';
import { formPrivacyLink, privacyPolicyLink } from '../../src/lib/policy-pins';
import { readSellerContact } from '../../src/lib/seller-contact';
import { isSafeHref } from '@levuche/ui';
import { SharePicture } from '../../src/components/share-picture';
import {
  levucheLink,
  refIn,
  SHARE_PICTURE,
  searchTitle,
  shareText,
  describedByHome,
  facePage,
  searchName,
  siteName,
  tagOutboundLinks,
} from '../../src/lib/sharing';
import { ImageResponse } from '../generated/og/index.edge.js';
import css from '../generated/site.css';
import faviconIco from '../../public/favicon.ico';
import faviconSvg from '../../public/favicon.svg';
import appleTouchIcon from '../../public/apple-touch-icon.png';
import { timeLeft } from '../../src/lib/preview-link.ts';
import type { InApp, Missing, PageLook, PreviewBadge, Renderer } from './serve';
import { withRef } from './owner-affiliates';
import { introDescription, payOnceWords } from './price';
import { androidOpenUrl, pictureOrigins } from './visitor';
import { creatorJsonLd, isProfilePage } from './structured-data';
import { AGE_ZERO } from './page-clock';
import { siteMenu, untitled } from '../../src/lib/site-menu.ts';

function document({
  title,
  shareTitle = title,
  description,
  url,
  image,
  imageAlt,
  noindex = false,
  searchConsoleCode = null,
  structuredData = '',
  about = false,
  site,
  inApp,
  design = {},
  refresh,
  look,
  clock = false,
  children,
}: {
  title: string;
  /** The title on a shared link's card; the page's own when left out. */
  shareTitle?: string;
  description?: string | null;
  url: string;
  image?: string | null;
  imageAlt?: string;
  noindex?: boolean;
  /** Google Search Console's code (src/lib/search-console.ts), on Home. */
  searchConsoleCode?: string | null;
  /** JSON-LD as an escaped script element (creatorJsonLd), or nothing. */
  structuredData?: string;
  /** The page is about its creator (isProfilePage). */
  about?: boolean;
  /** The creator's site's short name, which search results show. */
  site?: string;
  inApp: InApp;
  /** A creator's page design; Levuche's own pages are light and English. */
  design?: PageDesign;
  /**
   * Where to send the visitor on to at once, with no script: a form's next
   * link, once its answers are in (C7). The page shows the thank-you too,
   * for a browser that doesn't follow it.
   */
  refresh?: string;
  /** The creator's browser bar colour and site icon (C17), when set. */
  look?: PageLook;
  /** The page shows a clock: the answer says its age here (page-clock.ts). */
  clock?: boolean;
  children: ReactNode;
}) {
  // The creator's own picture is a photo they chose; the drawn one is a PNG
  // of a known size (C17).
  const imageType = image?.endsWith('.jpg') ? 'image/jpeg' : 'image/png';
  const body = renderToStaticMarkup(
    <>
      {inApp ? (
        <OpenInBrowser inApp={inApp} url={url} language={design.language} />
      ) : null}
      {children}
    </>
  );
  // Pictures on the app (a background, a profile photo) start connecting
  // while the page is read, so they don't arrive after it's drawn (#3).
  // Nothing here holds up the first paint: the styles are inline, there are
  // no scripts, and fonts are the device's own unless the creator uploaded
  // one (C11). Those start loading at once and swap in when they arrive.
  const connect = pictureOrigins(body, URL.parse(url)?.origin ?? '');
  const fonts = pageFontPreloads(design);
  const meta = renderToStaticMarkup(
    <>
      <meta charSet="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      {connect.map((origin) => (
        <link key={origin} rel="preconnect" href={origin} />
      ))}
      {fonts.map((font) => (
        <link
          key={font.href}
          rel="preload"
          as="font"
          type={font.type}
          href={font.href}
          crossOrigin="anonymous"
        />
      ))}
      <title>{title}</title>
      {description ? <meta name="description" content={description} /> : null}
      {noindex ? <meta name="robots" content="noindex" /> : null}
      {searchConsoleCode ? (
        <meta name="google-site-verification" content={searchConsoleCode} />
      ) : null}
      {refresh ? (
        <meta httpEquiv="refresh" content={`0;url=${refresh}`} />
      ) : null}
      <link rel="canonical" href={url} />
      {look?.icon ? (
        <>
          {/* The creator's own icon (C17), a square PNG (serve.ts). */}
          <link rel="icon" href={look.icon} type="image/png" />
          <link rel="apple-touch-icon" href={look.icon} />
        </>
      ) : (
        <>
          {/* Levuche's icons, at the root of every host (serve.ts, ICONS). */}
          <link rel="icon" href="/favicon.ico" sizes="48x48" />
          <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
          <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
        </>
      )}
      {look?.barColor ? (
        <meta name="theme-color" content={look.barColor} />
      ) : null}
      <meta property="og:type" content={about ? 'profile' : 'website'} />
      {site ? <meta property="og:site_name" content={site} /> : null}
      <meta property="og:title" content={shareTitle} />
      <meta property="og:url" content={url} />
      {description ? (
        <meta property="og:description" content={description} />
      ) : null}
      {image ? (
        <>
          <meta property="og:image" content={image} />
          <meta property="og:image:type" content={imageType} />
          <meta
            property="og:image:width"
            content={String(SHARE_PICTURE.width)}
          />
          <meta
            property="og:image:height"
            content={String(SHARE_PICTURE.height)}
          />
          {imageAlt ? (
            <meta property="og:image:alt" content={imageAlt} />
          ) : null}
        </>
      ) : null}
      <meta
        name="twitter:card"
        content={image ? 'summary_large_image' : 'summary'}
      />
      <meta name="color-scheme" content={colorScheme(design)} />
    </>
  );
  // The stylesheet is our own, built from sites/src/site.css: never a creator's words.
  // readDesign keeps only a language tag (letters, digits and hyphens), and
  // the root's style holds only colour codes and fixed words (#285).
  const lang = pageLanguage(design);
  const root = pageRootStyle(design);
  // A right-to-left language reads right to left (ui#471); fixed words only.
  const dir = pageDirection(design) ? ' dir="rtl"' : '';
  return `<!doctype html><html lang="${lang}"${dir} style="${clock ? `${AGE_ZERO};` : ''}${root}"><head>${meta}${structuredData}<style>${css}</style></head><body class="bg-lv-surface text-lv-text font-sans antialiased">${body}</body></html>`;
}

/**
 * A slim bar inside a social app's own browser, which hides the address
 * bar: on Android a link opens the page in the phone's browser, and on an
 * iPhone, where no link can, it says where the app keeps that button.
 */
function OpenInBrowser({
  inApp,
  url,
  language,
}: {
  inApp: Exclude<InApp, null>;
  url: string;
  /** The page's language (#1335); Levuche's own pages have none: English. */
  language?: string;
}) {
  const { openInBrowser, openHow } = visitorWords(language);
  return (
    <p
      data-open-in-browser
      className="bg-lv-surface-2 text-lv-text m-0 px-4 py-2 text-center text-sm"
    >
      {inApp === 'android' ? (
        <a
          href={androidOpenUrl(url)}
          className="text-lv-link font-semibold underline underline-offset-4"
        >
          {openInBrowser}
        </a>
      ) : (
        <>
          {openHow.before} <span aria-hidden="true">•••</span>
          <span className="sr-only">{openHow.menu}</span> {openHow.after}
        </>
      )}
    </p>
  );
}

const MISSING: Record<
  Missing,
  {
    title: string;
    say: (handle: string) => string;
    link?: 'claim' | 'home' | 'retry' | 'open';
  }
> = {
  free: {
    title: 'This address is free',
    say: (handle) =>
      `Nobody has ${handle}.levuche.page yet. It could be yours: make one page for all your links.`,
    link: 'claim',
  },
  none: {
    title: 'No page here',
    say: () => 'There’s no page at this address.',
  },
  'not-live': {
    title: 'Not live yet',
    say: () => 'This page is still being made. Check back soon to see it.',
  },
  offline: {
    title: 'Not available',
    say: () =>
      'This page isn’t available right now. Its owner took it offline.',
  },
  paused: {
    title: 'Not available',
    say: () => 'This page isn’t available right now.',
  },
  removed: {
    title: 'Page removed',
    say: () => 'This page was removed by its owner.',
  },
  'no-page': {
    title: 'Page not found',
    say: () => 'This site has no page at this address.',
    link: 'home',
  },
  'preview-ended': {
    title: 'This preview has ended',
    say: () =>
      'The link to this preview has ended. Ask whoever sent it for a new one.',
  },
  'test-ended': {
    title: 'This test page has ended',
    say: () =>
      'A test link works for a day. Make a new one on the tools screen in Levuche.',
  },
  'press-again': {
    title: 'This can’t be done from here',
    say: () =>
      'Open the page again, then try once more. Nothing was changed or charged.',
    link: 'open',
  },
  error: {
    title: 'Something went wrong',
    say: () => 'This page didn’t load. Try again in a moment.',
    link: 'retry',
  },
};

function Missing({
  why,
  handle,
  base,
  url,
  app,
  website,
}: {
  why: Missing;
  handle: string;
  base: string;
  url: string;
  app: string;
  website: string;
}) {
  const { title, say, link } = MISSING[why];
  const linkClass =
    'bg-lv-primary text-lv-on-primary rounded-full px-5 py-3 font-semibold no-underline';
  return (
    <main className="mx-auto flex min-h-[80dvh] max-w-xl flex-col items-center justify-center gap-4 px-6 py-16 text-center">
      <a
        href={levucheLink(website, 'logo')}
        className={`${logoClasses({ dark: false })} mb-4`}
        data-levuche-logo=""
      >
        <LevucheLogoMark />
      </a>
      <h1 className="text-h2 m-0">{title}</h1>
      <p className="text-lv-text-2 m-0">{say(handle)}</p>
      {link === 'claim' ? (
        <a
          className={linkClass}
          href={levucheLink(
            `${app}/new?handle=${encodeURIComponent(handle)}`,
            'claim'
          )}
        >
          Make it yours
        </a>
      ) : link === 'home' ? (
        <a className={linkClass} href={`${base}/`}>
          Go to the home page
        </a>
      ) : link === 'retry' || link === 'open' ? (
        <a className={linkClass} href={url}>
          {link === 'open' ? 'Open it' : 'Try again'}
        </a>
      ) : null}
      <a
        href={levucheLink(website, 'made_with')}
        className="text-lv-text-2 mt-6 text-sm underline-offset-4 hover:underline"
      >
        Made with Levuche
      </a>
    </main>
  );
}

/*
 * A preview link's marks (sites/src/preview.ts): a note at the top saying
 * what this is, and a "Preview only" badge that stays on screen, saying
 * when the link ends. Both sit outside the creator's page, so its custom
 * style (scoped to the page's own element, @levuche/ui custom-style.ts)
 * can't reach them; their own style is set with !important, and the badge
 * comes last at the highest layer, so nothing drawn before it covers it.
 */
const PREVIEW_STYLE = `
#lv-preview-note{all:initial!important;display:block!important;box-sizing:border-box!important;width:100%!important;padding:10px 16px!important;background:#1e1b4b!important;color:#fff!important;font:600 14px/1.4 system-ui,-apple-system,sans-serif!important;text-align:center!important}
#lv-preview-note a{all:revert!important;display:inline-block!important;padding:4px!important;color:#fde68a!important;font:inherit!important;text-decoration:underline!important;cursor:pointer!important}
#lv-preview-note a:focus-visible{outline:2px solid #fff!important;outline-offset:2px!important}
#lv-preview-badge{all:initial!important;position:fixed!important;z-index:2147483647!important;left:50%!important;bottom:max(16px,env(safe-area-inset-bottom))!important;transform:translateX(-50%)!important;display:flex!important;visibility:visible!important;opacity:1!important;align-items:center!important;gap:8px!important;max-width:calc(100vw - 32px)!important;box-sizing:border-box!important;padding:8px 14px!important;border-radius:999px!important;background:#1e1b4b!important;color:#fff!important;font:600 14px/1.3 system-ui,-apple-system,sans-serif!important;box-shadow:0 4px 16px rgba(0,0,0,.25)!important;pointer-events:none!important;white-space:nowrap!important}
#lv-preview-badge strong{all:initial!important;color:#fde68a!important;font:700 14px/1.3 system-ui,-apple-system,sans-serif!important;white-space:nowrap!important}
#lv-preview-badge time{all:initial!important;color:#fff!important;font:400 14px/1.3 system-ui,-apple-system,sans-serif!important;white-space:nowrap!important}
#lv-preview-room{all:initial!important;display:block!important;height:72px!important}
@media(max-width:639px){:has(header[data-page-menu=shelf])~#lv-preview-badge{bottom:84px!important}}
`;

function PreviewNote({
  address,
  startOver,
}: Pick<PreviewBadge, 'address' | 'startOver'>) {
  return (
    <p id="lv-preview-note" data-preview-note="" role="note">
      A preview of {address} before it’s published. Forms don’t send and nothing
      can be bought here.
      {/* Taps changed what shows: the way back to a new visitor's view. */}
      {startOver ? (
        <>
          {' '}
          <a href={startOver}>Start over as a new visitor</a>
        </>
      ) : null}
    </p>
  );
}

function PreviewBadgeMark({ endsAt, now }: PreviewBadge) {
  return (
    <>
      <div id="lv-preview-room" aria-hidden="true" />
      <p id="lv-preview-badge" data-preview-badge="" role="status">
        <strong>Preview only</strong>
        <time dateTime={endsAt}>Link ends in {timeLeft(endsAt, now)}</time>
      </p>
    </>
  );
}

/** The page drawn between a preview's note and badge, when it's one. */
function withPreview(preview: PreviewBadge | undefined, page: ReactNode) {
  if (!preview) return page;
  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: PREVIEW_STYLE }} />
      <PreviewNote {...preview} />
      {page}
      <PreviewBadgeMark {...preview} />
    </>
  );
}

/** What Levuche does, for the intro on levuche.page itself. */
const introPoints = (price: string | null): [string, string][] => [
  [
    'Your own address.',
    'Get yourname.levuche.page: one name, one site, yours alone.',
  ],
  [
    'Ready-made sections.',
    'Build your page in your own brand. It looks right on every phone.',
  ],
  [
    'One link for every reel.',
    'Put it in your bio and send every follower to one place.',
  ],
  ['Pay once.', payOnceWords(price)],
];

/**
 * What Levuche is, a way to start and a way to read more: levuche.page
 * itself, and (with `free`) an address nobody has yet, which it offers:
 * its handle, and the address as this Worker serves it (maya.levuche.page,
 * or sites-dev.levuche.com/maya on dev).
 */
function Intro({
  app,
  website,
  free,
  price,
}: {
  app: string;
  website: string;
  free?: { handle: string; address: string };
  price: string | null;
}) {
  const button =
    'inline-flex min-h-12 items-center justify-center rounded-full border-2 px-6 font-semibold no-underline';
  return (
    <main className="mx-auto flex min-h-[90dvh] max-w-2xl flex-col justify-center gap-6 px-6 py-16">
      <a
        href={levucheLink(website, 'logo')}
        className={logoClasses({ dark: false })}
        data-levuche-logo=""
      >
        <LevucheLogoMark />
      </a>
      {free ? (
        <>
          <h1 className="text-h1 m-0 break-words">{free.address} is free</h1>
          <p className="text-lead text-lv-text-2 m-0">
            Nobody has this address yet. It could be yours: Levuche turns your
            Instagram link into a small website in your own brand.
          </p>
        </>
      ) : (
        <>
          <h1 className="text-h1 m-0">Your link in bio, now a website.</h1>
          <p className="text-lead text-lv-text-2 m-0">
            Levuche turns your Instagram link into a small website in your own
            brand.
          </p>
        </>
      )}
      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        {introPoints(price).map(([lead, rest]) => (
          <li key={lead} className="flex gap-3">
            <span aria-hidden="true" className="text-lv-primary font-bold">
              ✓
            </span>
            <span>
              <strong>{lead}</strong>{' '}
              <span className="text-lv-text-2">{rest}</span>
            </span>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-3 pt-2">
        <a
          href={levucheLink(
            free
              ? `${app}/new?handle=${encodeURIComponent(free.handle)}`
              : `${app}/new`,
            'claim'
          )}
          className={`${button} bg-lv-primary text-lv-on-primary border-transparent`}
        >
          {free ? 'Make it yours' : 'Get started'}
        </a>
        <a
          href={levucheLink(website, 'learn_more')}
          className={`${button} border-lv-line text-lv-link bg-transparent`}
        >
          Learn more
        </a>
      </div>
    </main>
  );
}

/** Where "Report this page" (#33) opens, for this page of the site. */
const reportUrl = (app: string, handle: string, path: string) =>
  `${app}/report/${encodeURIComponent(handle)}${path ? `?page=${encodeURIComponent(path)}` : ''}`;

/** The longest a profile photo can be, for the sharing picture. */
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

/**
 * The profile photo as a data: address the picture drawer can read, or
 * null to show initials. Pictures uploaded here are WebP, which the drawer
 * can't read, so Cloudflare is asked for a JPEG (Images transformations on
 * the levuche.page zone, docs/DEPLOY.md); where that's off, a photo that
 * isn't already a JPEG or PNG gives initials.
 */
async function photoData(photo: string | null) {
  const cut = await cutPicture(photo, {
    width: 400,
    height: 400,
    format: 'jpeg',
  });
  if (!cut) return null;
  const bytes = new Uint8Array(cut.bytes);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000)
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${cut.type};base64,${btoa(binary)}`;
}

/**
 * A picture on https, cut to `width` × `height` (cover) as a JPEG or PNG
 * by Cloudflare (Images transformations on the levuche.page zone,
 * docs/DEPLOY.md). Where that's off, a picture already a JPEG or PNG
 * comes back as it is, and any other is null. Null too when it can't be
 * fetched or is too big.
 */
async function cutPicture(
  src: string | null,
  {
    width,
    height,
    format,
  }: { width: number; height: number; format: 'jpeg' | 'png' }
): Promise<{ bytes: ArrayBuffer; type: string } | null> {
  if (!src?.startsWith('https://')) return null;
  try {
    const response = await fetch(src, {
      signal: AbortSignal.timeout(4000),
      cf: { image: { width, height, fit: 'cover', format, quality: 85 } },
    } as RequestInit);
    const type = response.headers.get('Content-Type')?.split(';')[0].trim();
    if (!response.ok || (type !== 'image/jpeg' && type !== 'image/png'))
      return null;
    const bytes = await response.arrayBuffer();
    if (bytes.byteLength > MAX_PHOTO_BYTES) return null;
    return { bytes, type };
  } catch {
    return null;
  }
}

export const render: Renderer = {
  async share({ card }) {
    const photo = await photoData(card.photo);
    const response = new ImageResponse(
      <SharePicture card={card} photo={photo} />,
      SHARE_PICTURE
    );
    if (!response.ok) throw new Error('The sharing picture was not drawn');
    return response.arrayBuffer();
  },
  picture({ src, width, height, format }) {
    return cutPicture(src, { width, height, format });
  },
  intro({ inApp, url, app, website, price }) {
    return document({
      title: 'Levuche: your link in bio, now a website',
      description: introDescription(price),
      url,
      inApp,
      children: <Intro app={app} website={website} price={price} />,
    });
  },
  async page({
    site,
    page,
    snapshot,
    inApp,
    app,
    website,
    noindex,
    searchConsoleCode,
    sharePicture,
    policies,
    form,
    refresh,
    states,
    look,
    sales,
    badge,
    example,
    affiliate,
    program,
    account,
    preview,
    madeWith,
    drawnAt,
  }) {
    const pageName = siteName(snapshot.pages, site.handle);
    const { title, description } = shareText(page, pageName);
    // A page beside Home seldom has a profile, so the site's name comes from
    // Home: "About | Lena Cole", never the address.
    const shared =
      page.path && !page.shareTitle ? `${page.title} | ${pageName}` : title;
    // Tagging links to other sites (#7) is the creator's choice, published
    // with the page (on for new pages, #459); links to this site itself are
    // never tagged. Each carries the handle and its section's type.
    const own = withOwnBase(page.blocks, site.base);
    const blocks = snapshot.settings?.tagLinks
      ? tagOutboundLinks(own, [new URL(site.base).hostname], site.handle)
      : own;
    const design = readDesign(snapshot.theme);
    // The creator's Privacy policy, under each form and sign-up (#10), or
    // Levuche's when they have none (#662).
    const privacy = formPrivacyLink(
      privacyPolicyLink(
        policies,
        legalLinks(snapshot.legal, isSafeHref),
        site.base
      ),
      website
    );
    return document({
      // The home page's title says what the creator does too (#682).
      title: page.path ? shared : searchTitle(page, pageName),
      shareTitle: shared,
      description: description ?? describedByHome(page, snapshot.pages),
      url: page.path ? `${site.base}/${page.path}` : `${site.base}/`,
      image: sharePicture,
      imageAlt: pageName,
      noindex,
      searchConsoleCode,
      // Who the page is about (#321), only where search engines may list it.
      structuredData: creatorJsonLd({
        site,
        page,
        home: facePage(snapshot.pages) ?? page,
        pages: snapshot.pages,
        noindex,
      }),
      about: isProfilePage(page),
      site: searchName(snapshot.pages, site.handle),
      inApp,
      design,
      refresh: refresh && ownHref(refresh, site.base),
      look,
      clock: drawnAt !== undefined,
      children: withPreview(
        preview,
        <CreatorPage
          blocks={pageBlocks(blocks, undefined, {
            anchors: snapshot.pages.length > 1,
            forVisitors: true,
            forms: { state: form },
            states,
            sales,
            privacy,
            title: untitled(page),
            drawnAt,
          })}
          overlays={pageOverlaySheets(blocks, {
            drawnAt,
            forVisitors: true,
            forms: { state: form },
            states,
            sales,
            privacy,
          })}
          frame={page.frame}
          theme={pageTheme(design, blocks)}
          words={await wordsForPage(design)}
          layouts={page.layouts as PageLayouts}
          title={untitled(page)}
          menu={siteMenu(snapshot.pages, {
            base: site.base,
            at: page.path,
            handle: site.handle,
          })}
          badge={
            example ? (
              <PageBadge app={app} handle={site.handle} example />
            ) : badge ? (
              <PageBadge app={app} handle={site.handle} affiliate={affiliate} />
            ) : null
          }
          footer={
            <SiteFooter
              legal={snapshot.legal}
              policies={policies}
              base={site.base}
              report={reportUrl(app, site.handle, page.path)}
              handle={site.handle}
              website={website}
              tagLinks={snapshot.settings?.tagLinks}
              madeWith={madeWith}
              affiliate={affiliate}
              program={program}
              account={account}
            />
          }
        />
      ),
    });
  },
  async policy({
    site,
    policy,
    snapshot,
    inApp,
    app,
    website,
    noindex,
    sharePicture,
    policies,
    look,
    badge,
    affiliate,
    program,
    account,
    preview,
    madeWith,
  }) {
    const pageName = siteName(snapshot.pages, site.handle);
    const design = readDesign(snapshot.theme);
    return document({
      title: `${policy.title} | ${pageName}`,
      description: policy.description || null,
      url: `${site.base}/${policy.slug}`,
      site: searchName(snapshot.pages, site.handle),
      image: sharePicture,
      imageAlt: pageName,
      noindex,
      inApp,
      design,
      look,
      children: withPreview(
        preview,
        <PolicyView
          policy={policy}
          theme={designTheme(design)}
          words={await wordsForPage(design)}
          pageName={pageName}
          home={`${site.base}/`}
          menu={siteMenu(snapshot.pages, {
            base: site.base,
            at: policy.slug,
            handle: site.handle,
          })}
          badge={
            badge ? (
              <PageBadge app={app} handle={site.handle} affiliate={affiliate} />
            ) : null
          }
          footer={
            <SiteFooter
              legal={snapshot.legal}
              policies={policies}
              base={site.base}
              report={reportUrl(app, site.handle, policy.slug)}
              handle={site.handle}
              website={website}
              tagLinks={snapshot.settings?.tagLinks}
              madeWith={madeWith}
              affiliate={affiliate}
              program={program}
              account={account}
            />
          }
        />
      ),
    });
  },
  async program({
    site,
    snapshot,
    inApp,
    app,
    website,
    noindex,
    sharePicture,
    policies,
    look,
    badge,
    affiliate,
    program,
    account,
    programs,
    joinHref,
    termsHref,
    terms,
    madeWith,
  }) {
    // The terms read like one of the page's policies, with their version.
    if (terms)
      return render.policy({
        site,
        policy: {
          policyId: PROGRAM_TERMS_PATH,
          kind: 'terms',
          title: PROGRAM_WORDS.termsTitle,
          description: PROGRAM_WORDS.version(terms.version),
          slug: PROGRAM_TERMS_PATH,
          body: terms.body,
          number: 1,
          publishedAt: terms.effectiveAt,
        },
        snapshot,
        inApp,
        app,
        website,
        noindex,
        sharePicture,
        policies,
        look,
        badge,
        madeWith,
        affiliate,
        program,
      });
    const pageName = siteName(snapshot.pages, site.handle);
    const design = readDesign(snapshot.theme);
    return document({
      title: `${PROGRAM_WORDS.link} | ${pageName}`,
      description: PROGRAM_WORDS.lead,
      url: program,
      site: searchName(snapshot.pages, site.handle),
      image: sharePicture,
      imageAlt: pageName,
      noindex,
      inApp,
      design,
      look,
      children: (
        <ProgramView
          programs={programs}
          pageName={pageName}
          home={`${site.base}/`}
          joinHref={joinHref}
          termsHref={termsHref}
          theme={designTheme(design)}
          menu={siteMenu(snapshot.pages, {
            base: site.base,
            at: PROGRAM_PATH,
            handle: site.handle,
          })}
          badge={
            badge ? (
              <PageBadge app={app} handle={site.handle} affiliate={affiliate} />
            ) : null
          }
          footer={
            <SiteFooter
              legal={snapshot.legal}
              policies={policies}
              base={site.base}
              report={reportUrl(app, site.handle, PROGRAM_PATH)}
              handle={site.handle}
              website={website}
              tagLinks={snapshot.settings?.tagLinks}
              madeWith={madeWith}
              affiliate={affiliate}
              program={program}
              account={account}
            />
          }
        />
      ),
    });
  },
  buy({
    site,
    snapshot,
    inApp,
    app,
    website,
    policies,
    look,
    view,
    affiliate,
    madeWith,
  }) {
    const pageName = siteName(snapshot.pages, site.handle);
    const design = readDesign(snapshot.theme);
    // The page's own Terms, Refund and Privacy policies: a written one at
    // its address on the page, else the link the creator pasted.
    const linked = legalLinks(snapshot.legal, isSafeHref);
    const policyHref = (kind: 'terms' | 'refund' | 'privacy' | 'shipping') => {
      const written = policies.find((one) => one.kind === kind);
      if (written) return `${site.base}/${written.slug}`;
      return linked.find((one) => one.kind === kind)?.href;
    };
    const origin = new URL(site.base).origin;
    const buyAddress = view.action.split('?')[0];
    return document({
      title: `${view.title} | ${pageName}`,
      // Without an affiliate's code: never in the page's own address.
      url: `${origin}${buyAddress}`,
      noindex: true,
      inApp,
      design,
      look,
      children: (
        <BuyView
          state={view.state}
          claim={view.claim}
          title={view.title}
          detail={view.detail}
          image={view.image}
          price={view.price ? view.priceLine || null : null}
          amount={view.amount}
          seller={view.seller}
          contact={readSellerContact(snapshot.legal)}
          refundText={view.refundText}
          termsHref={policyHref('terms')}
          refundHref={policyHref('refund')}
          privacyHref={policyHref('privacy')}
          action={view.action}
          retry={view.retry}
          nonce={view.nonce}
          values={view.values}
          invalid={view.invalid}
          tip={view.tip}
          service={view.service}
          membership={view.membership}
          ship={view.ship}
          shippingHref={policyHref('shipping')}
          call={view.call}
          news={view.news}
          remind={view.remind}
          code={view.code}
          home={withRef(`${site.base}/`, refIn(view.action) ?? null)}
          theme={designTheme(design)}
          footer={
            <SiteFooter
              legal={snapshot.legal}
              policies={policies}
              base={site.base}
              report={reportUrl(
                app,
                site.handle,
                buyAddress.replace(/^\/+/, '')
              )}
              handle={site.handle}
              website={website}
              tagLinks={snapshot.settings?.tagLinks}
              madeWith={madeWith}
              affiliate={affiliate}
            />
          }
        />
      ),
    });
  },
  account({
    site,
    snapshot,
    inApp,
    app,
    website,
    policies,
    look,
    name,
    view,
    pages,
    madeWith,
  }) {
    const design = snapshot ? readDesign(snapshot.theme) : {};
    const [tab, path] = {
      access: [BUYER_ACCOUNT_WORDS.signIn, ACCESS_PATH],
      account: [BUYER_ACCOUNT_WORDS.link, ACCOUNT_PATH],
      members: [MEMBER_WORDS.area, 'members'],
      membership: [MEMBER_WORDS.membership, 'account/membership'],
    }[view.view];
    const footer = snapshot ? (
      <SiteFooter
        legal={snapshot.legal}
        policies={policies}
        base={pages}
        report={reportUrl(app, site.handle, path)}
        handle={site.handle}
        website={website}
        tagLinks={snapshot.settings?.tagLinks}
        madeWith={madeWith}
      />
    ) : undefined;
    // A member's sections, as a page draws its own: links to the creator's
    // own pages go to them.
    const sections =
      view.view === 'members' && view.state === 'open'
        ? withOwnBase(view.sections, pages)
        : [];
    return document({
      title: `${tab} | ${name}`,
      // Never the emailed link's own address: its token stays out of the head.
      url: `${site.base}/${path}`,
      noindex: true,
      inApp,
      design,
      look,
      children:
        view.view === 'members' || view.view === 'membership' ? (
          <MembersPageView
            view={view}
            sections={sections}
            seller={name}
            theme={snapshot ? pageTheme(design, sections) : undefined}
            footer={footer}
          />
        ) : (
          <BuyerAccountView
            view={view}
            seller={name}
            home={`${pages}/`}
            theme={snapshot ? designTheme(design) : undefined}
            footer={footer}
          />
        ),
    });
  },
  order({
    site,
    snapshot,
    inApp,
    app,
    website,
    policies,
    look,
    url,
    order,
    link,
    consent,
    fileNote,
    summary,
    service,
    zone,
    change,
    callNote,
    accountHref,
    pages,
    madeWith,
  }) {
    const pageName = site
      ? siteName(snapshot?.pages ?? [], site.handle)
      : 'Levuche';
    const design = snapshot ? readDesign(snapshot.theme) : {};
    const title = order?.title || order?.seller || 'Your order';
    return document({
      // The address without its query: the token stays out of the head.
      title: `${title} | ${pageName}`,
      url,
      noindex: true,
      inApp,
      design,
      look,
      children: (
        <OrderView
          order={order}
          link={link}
          orderPath={new URL(url).pathname.replace(
            /\/(file|invoice|invoice-email|work|pay)$/,
            ''
          )}
          consent={consent}
          fileNote={fileNote}
          summary={summary}
          service={service}
          zone={zone}
          change={change}
          callNote={callNote}
          accountHref={accountHref}
          contact={snapshot ? readSellerContact(snapshot.legal) : null}
          home={pages ? `${pages}/` : undefined}
          theme={snapshot ? designTheme(design) : undefined}
          footer={
            site && snapshot ? (
              <SiteFooter
                legal={snapshot.legal}
                policies={policies}
                base={pages ?? site.base}
                report={reportUrl(app, site.handle, 'order')}
                handle={site.handle}
                website={website}
                tagLinks={snapshot.settings?.tagLinks}
                madeWith={madeWith}
              />
            ) : undefined
          }
        />
      ),
    });
  },
  icon(name) {
    // Bundled by the Data and Text rules in sites/wrangler.jsonc; typed
    // loosely because Next.js has its own types for these imports.
    if (name === 'favicon.svg') return faviconSvg as unknown as string;
    return (name === 'favicon.ico'
      ? faviconIco
      : appleTouchIcon) as unknown as ArrayBuffer;
  },
  missing({ why, site, inApp, url, app, website, price }) {
    const here = site.path ? `${site.base}/${site.path}` : `${site.base}/`;
    return document({
      title: MISSING[why].title,
      url: here,
      inApp,
      children:
        why === 'free' ? (
          <Intro
            app={app}
            website={website}
            price={price}
            free={{
              handle: site.handle,
              address: site.base.replace(/^https:\/\//, ''),
            }}
          />
        ) : (
          <Missing
            why={why}
            handle={site.handle}
            base={site.base}
            url={why === 'error' || why === 'press-again' ? url : here}
            app={app}
            website={website}
          />
        ),
    });
  },
};
