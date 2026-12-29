/*
 * A showcase page at one of its share links (#565), drawn by both
 * /showcase/<name>/<code> and an older /showcase/<token>.
 */
import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { cache } from 'react';
import type { ReactNode } from 'react';
import { cn } from '@levuche/kit';
import type { PageLayouts } from '@levuche/ui';
import { Card } from '@/components/app-ui';
import { CreatorPage } from '@/components/creator-page';
import { pageBlocks, pageOverlaySheets } from '@/components/page-blocks';
import { PageShell } from '@/components/page-shell';
import { SiteFooter } from '@/components/site-footer';
import { isSellingBlock } from '@/lib/blocks';
import { buttonClasses } from '@/lib/button';
import { formatDay } from '@/lib/app-dates';
import { readDesign } from '@/lib/design';
import { siteAddress } from '@/lib/handle';
import { ownPath, withOwnLinks } from '@/lib/own-links';
import { pageTheme } from '@/lib/page-fonts';
import { wordsForPage } from '@/lib/page-words';
import {
  isShowcaseLinkToken,
  leftOutOfShowcase,
  showcaseLinkPath,
  showcaseName,
  SHOWCASE_WORDS as WORDS,
} from '@/lib/showcase';
import { showcasePreview } from '@/lib/showcase-card';
import { showcaseByToken } from '@/lib/showcase-store';
import {
  removedShowcaseAtLink,
  undoable,
  type RemovedShowcase,
} from '@/lib/showcase-takedowns';
import { SHARE_PICTURE } from '@/lib/sharing';
import { siteMenu, untitled } from '@/lib/site-menu';
import { privacyUrl, site } from '@/lib/site';
import { database } from '@/lib/sites';
import { pagePictureSizes } from '@/lib/sized-pictures';
import { getUser } from '@/lib/buildbase';
import { isStaff } from '@/lib/staff';
import { UNDO_MINUTES } from '@/lib/showcase';
import { UNDO_COOKIE } from '@/lib/undo-cookie';
import { cookies } from 'next/headers';
import { quickCopyHref } from '@/lib/quick-copy';
import { ShowcaseTags } from '@/components/showcase-tags';

// A private link about someone who hasn't said yes: never indexed, archived
// or cached, and the token isn't sent on as a referrer when a visitor
// follows a link on the page. The headers say the same (next.config.ts).
// This is the card that names nobody, Levuche's own: for an example, a link
// that doesn't work and the notices. A showcase made for someone has its
// own (showcaseLinkMetadata). No og:url, so the card never repeats the
// link. No tags, cookie banner or error tracking load here
// (src/lib/private-paths.ts), except an example's (permanent) tags and
// banner (ShowcaseTags, 20 Dec 2026).
export const showcaseMetadata: Metadata = {
  title: WORDS.title,
  description: WORDS.card.line,
  openGraph: {
    type: 'website',
    siteName: site.name,
    title: WORDS.title,
    description: WORDS.card.line,
    images: [
      {
        url: WORDS.card.picture,
        width: 1200,
        height: 630,
        alt: WORDS.card.pictureAlt,
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: WORDS.title,
    description: WORDS.card.line,
    images: [WORDS.card.picture],
  },
  robots: {
    index: false,
    follow: false,
    nocache: true,
    noarchive: true,
    nosnippet: true,
    noimageindex: true,
    googleBot: { index: false, follow: false, noimageindex: true },
  },
  referrer: 'no-referrer',
};

/** Whether a showcase's link shows a section: never one that collects, speaks or sells for the creator. */
export const shownOnLink = (type: string) =>
  !leftOutOfShowcase(type) && !isSellingBlock(type);

/** The showcase at a link, read once for the card and the page. */
const showcaseAt = cache(async (token: string) =>
  showcaseByToken(await database(), token)
);

/**
 * What a showcase link tells a chat app (22 Dec 2026, in place of the
 * 12 Dec rule that its card name nobody): "A page made for @handle", the
 * name on the creator's page, and a picture: the page's own sharing picture
 * (C17) where it has one, else a phone showing their page (showcase-card.ts,
 * card.png/route.tsx), so a direct message reads as made for them, not as
 * an ad. It stays out of search like the rest. An
 * example (a permanent showcase), a link that doesn't work and the notices
 * keep Levuche's card.
 */
export async function showcaseLinkMetadata(token: string): Promise<Metadata> {
  if (!isShowcaseLinkToken(token)) return showcaseMetadata;
  const found = await showcaseAt(token).catch(() => null);
  if (!found || found.permanent) return showcaseMetadata;
  const preview = await showcasePreview(found, token, shownOnLink);
  if (!preview) return showcaseMetadata;
  const { title, line, pictureAlt } = preview.words;
  return {
    ...showcaseMetadata,
    title,
    description: line,
    openGraph: {
      type: 'website',
      siteName: site.name,
      title,
      description: line,
      images: [
        {
          url: preview.picturePath,
          width: SHARE_PICTURE.width,
          height: SHARE_PICTURE.height,
          // The page's own picture is sent as a photo; the drawn one is a PNG.
          ...(preview.own ? {} : { type: 'image/png' }),
          alt: pictureAlt,
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description: line,
      images: [{ url: preview.picturePath, alt: pictureAlt }],
    },
  };
}

/**
 * The showcase page's frame: scripts, links that open a tab and downloads
 * work in it, and it has an origin of its own (no allow-same-origin), apart
 * from the app's. A link pressed in it can take the visitor on (top navigation on a press only). The frame's
 * own response is sandboxed too (src/lib/private-paths.ts), so opened on
 * its own it's no different.
 */
export const SHOWCASE_FRAME = {
  query: 'frame',
  sandbox:
    'allow-scripts allow-popups allow-popups-to-escape-sandbox allow-downloads allow-top-navigation-by-user-activation',
} as const;

/** A path with the visit's query kept, as a redirect needs it. */
/** A page of the showcase at `here`, drawn alone for the frame. */
const pageHref = (here: string, path: string) =>
  `${here}?${SHOWCASE_FRAME.query}=1${path ? `&page=${path}` : ''}`;

function withQuery(
  path: string,
  query: Record<string, string | string[] | undefined>
): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(query))
    for (const one of Array.isArray(value) ? value : [value])
      if (one !== undefined) search.append(key, one);
  const text = search.toString();
  return text ? `${path}?${text}` : path;
}

/** A plain page for an ended link, or the question before a removal. */
function Notice({
  title,
  body,
  children,
}: {
  title: string;
  body: string;
  children?: React.ReactNode;
}) {
  return (
    <main className="font-app mx-auto flex max-w-xl flex-1 flex-col gap-3 p-4 md:p-6">
      <h1 className="font-app-display text-app-display text-lv-text m-0 font-semibold">
        {title}
      </h1>
      <p className="m-0">{body}</p>
      {children}
    </main>
  );
}

/** A removed showcase's screen: Levuche's logo over one centred card. */
function RemovedScreen({
  title,
  body,
  children,
  ...props
}: {
  title: string;
  body: string;
  children?: ReactNode;
  'data-removed-showcase'?: string;
}) {
  return (
    <PageShell>
      <Card
        className="flex flex-col items-center gap-4 p-5 text-center sm:p-8"
        {...props}
      >
        <span
          aria-hidden
          className="bg-lv-surface-2 text-lv-text-2 grid size-12 place-items-center rounded-full"
        >
          <svg
            viewBox="0 0 24 24"
            className="size-6 fill-none stroke-current [stroke-width:1.75] [stroke-linecap:round] [stroke-linejoin:round]"
          >
            <path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8z" />
            <path d="M14 3v5h5M10 12.5l4 4M14 12.5l-4 4" />
          </svg>
        </span>
        <div className="flex flex-col gap-1">
          <h1 className="font-app-display text-app-display text-lv-text m-0 font-semibold">
            {title}
          </h1>
          <p className="text-lv-text-2 m-0">{body}</p>
        </div>
        {children}
      </Card>
    </PageShell>
  );
}

/**
 * The link a showcase was removed from (26 Dec 2026): whose page it was,
 * when it went, and Bring it back, which makes this same link open it again
 * (/api/showcase/bring-back). It never shows the page's photo, words or
 * pictures. Any other link that doesn't work stays "Page not found".
 */
function RemovedAtLink({
  removed,
  token,
  name,
}: {
  removed: RemovedShowcase;
  token: string;
  name?: string;
}) {
  const words = WORDS.removedLink;
  const facts = [
    [words.madeFor, showcaseName(removed.account)],
    [words.address, siteAddress(removed.handle)],
    [words.removedOn, formatDay(removed.removedAt.slice(0, 10))],
  ];
  return (
    <RemovedScreen
      title={words.title}
      body={words.body}
      data-removed-showcase={removed.handle}
    >
      <dl className="border-lv-line divide-lv-line m-0 w-full divide-y border-y text-left">
        {facts.map(([label, value]) => (
          <div
            key={label}
            className="flex flex-wrap items-baseline justify-between gap-x-4 py-2.5"
          >
            <dt className="text-lv-text-2">{label}</dt>
            <dd className="text-lv-text m-0 font-semibold wrap-anywhere">
              {value}
            </dd>
          </div>
        ))}
      </dl>
      {removed.bringBack === 'yes' ? (
        <form
          action="/api/showcase/bring-back"
          method="post"
          data-showcase-bring-back
          className="flex w-full flex-col items-center gap-3"
        >
          <input type="hidden" name="token" value={token} />
          {name ? <input type="hidden" name="name" value={name} /> : null}
          <p className="text-lv-text m-0">{words.ask}</p>
          <button type="submit" className={buttonClasses('primary', '', 'lg')}>
            {words.button}
          </button>
          <p className="text-app-small text-lv-text-2 m-0">{words.after}</p>
        </form>
      ) : (
        <p className="m-0" data-bring-back-refused={removed.bringBack}>
          {words.refused[removed.bringBack]}
        </p>
      )}
      <p className="text-app-small text-lv-text-2 m-0">
        {words.kept}{' '}
        <a
          href={privacyUrl}
          className="text-lv-link font-semibold underline underline-offset-4"
        >
          {words.keptLink}
        </a>
      </p>
    </RemovedScreen>
  );
}

/**
 * "This page is gone", with Undo for the team member who removed it, for
 * UNDO_MINUTES, in the browser they pressed Remove in (owner, 9 Dec 2026).
 * Everyone else sees only that it's gone.
 */
async function Removed({ refused }: { refused?: string }) {
  const token = (await cookies()).get(UNDO_COOKIE)?.value;
  const user = token ? await getUser().catch(() => null) : null;
  const open =
    token && user && isStaff(user)
      ? await undoable(await database(), token, user.id)
      : null;
  const why = refused ? WORDS.undo.refused[refused] : undefined;
  return (
    <RemovedScreen {...WORDS.removed}>
      {why ? (
        <p role="alert" data-undo-refused className="m-0 font-semibold">
          {why}
        </p>
      ) : null}
      {open ? (
        <form
          action="/api/showcase/undo"
          method="post"
          data-showcase-undo
          className="flex flex-col items-center gap-3"
        >
          <p className="m-0">{WORDS.undo.ask(UNDO_MINUTES)}</p>
          <button type="submit" className={buttonClasses('primary')}>
            {WORDS.undo.button}
          </button>
        </form>
      ) : null}
    </RemovedScreen>
  );
}

/**
 * A showcase page at one of its share links (#565): a page the Levuche team
 * made for a creator, shown to anyone with the link while it works, signed
 * in or not. A small amber "Preview only" badge floats at the bottom right
 * of every view; hovering it, or tapping it on a phone, opens who made the
 * page, that it isn't theirs or live, and Claim (#566) and Remove (#569).
 * Its summary is a <details>, so a tap or the keyboard opens the details
 * without a script; the panel shows while it's open or hovered. The
 * sections that would speak or collect for the creator are left out
 * (showcase.ts). Its own address on levuche.page shows nothing.
 */
export async function ShowcaseView({
  token,
  name,
  query,
}: {
  /** The link's code, or an older link's 64-letter token. */
  token: string;
  /** The page's name in the link, for /showcase/<name>/<code>. */
  name?: string;
  query: Record<string, string | string[] | undefined>;
}) {
  if (token === 'removed' && !name)
    return (
      <Removed
        refused={typeof query.undo === 'string' ? query.undo : undefined}
      />
    );
  const found = await showcaseAt(token);
  const home = found?.draft.pages.find((page) => page.path === '');
  if (token === 'gone' || !found || !home) {
    if (token === 'gone' && !name) return <Notice {...WORDS.gone} />;
    // The link it was removed from says so; any other link says nothing.
    const user = found ? null : await getUser().catch(() => null);
    const removed = found
      ? null
      : await removedShowcaseAtLink(await database(), token, {
          userId: user?.id ?? null,
          team: user ? isStaff(user) : false,
        });
    if (!removed) notFound();
    if (name && name !== removed.handle)
      redirect(showcaseLinkPath(token, removed.handle));
    return <RemovedAtLink removed={removed} token={token} name={name} />;
  }
  // The link's own address: the page's name and its code. A link whose
  // name isn't the page's now (the creator's address changed, or it was
  // typed wrong) is sent on to the one that is, as the code alone opened
  // it. An older link with no name stays as it is.
  const here = showcaseLinkPath(token, name ? found.handle : null);
  if (name && name !== found.handle) redirect(withQuery(here, query));
  // Remove asks first, and records nothing until it's answered (owner, 9
  // Dec 2026). A page of its own, so it works with no script.
  if (query.remove === '1' && !found.permanent)
    return (
      <Notice title={WORDS.confirmRemove.title} body={WORDS.confirmRemove.body}>
        <form
          action="/api/showcase/remove"
          method="post"
          data-showcase-confirm-remove
          className="mt-2 flex flex-wrap items-center gap-3"
        >
          <input type="hidden" name="token" value={token} />
          {name ? <input type="hidden" name="name" value={name} /> : null}
          <input type="hidden" name="confirm" value="yes" />
          <button type="submit" className={buttonClasses('danger')}>
            {WORDS.confirmRemove.yes}
          </button>
          <a href={here} className={buttonClasses('outline')}>
            {WORDS.confirmRemove.no}
          </a>
        </form>
      </Notice>
    );
  // A permanent showcase is an example linked from levuche.com: it says so,
  // and offers no claim or removal (owner, 9 Dec 2026).
  const words = found.permanent ? WORDS.permanent : WORDS;
  // The page the frame shows: Home, or another of the site's (#6), which
  // its menu opens inside the frame. What a showcase leaves out stays out of
  // every page.
  const pages = found.draft.pages.map((page) => ({
    ...page,
    blocks: page.blocks.filter((block) => shownOnLink(block.type)),
  }));
  const at = typeof query.page === 'string' ? query.page : '';
  const shown = pages.find((page) => page.path === at);
  if (!shown) notFound();
  const { blocks } = shown;
  const menu = siteMenu(pages, {
    base: here,
    at,
    handle: found.handle,
    href: (path) => pageHref(here, path),
  });
  // The page itself is drawn in a sandboxed frame (SHOWCASE_FRAME), at
  // this same address with ?frame=1, which sends the page alone. This
  // view keeps the badge, Claim, Remove and an example's tags, on the app's
  // own origin, so their forms post as they always have.
  if (query[SHOWCASE_FRAME.query] === '1') {
    // Each uploaded picture's size and smaller copies, as live (#1202).
    const pictures = await pagePictureSizes(await database(), blocks);
    const theme = pageTheme(readDesign(found.draft.theme), blocks);
    const words = await wordsForPage(theme);
    // A link to one of the site's own pages opens it in this frame, as the
    // menu does. Any other path has no address here, so it stays as typed.
    const linked = withOwnLinks(blocks, (link) => {
      const path = ownPath(link, []);
      return path !== null && pages.some((page) => page.path === path)
        ? pageHref(here, path)
        : link;
    });
    return (
      <CreatorPage
        blocks={pageBlocks(linked, undefined, {
          forVisitors: true,
          pictures,
          title: untitled(shown),
        })}
        overlays={pageOverlaySheets(linked, { forVisitors: true, pictures })}
        frame={shown.frame}
        // Where each section sits on each screen, as on the live page.
        layouts={shown.layouts as PageLayouts}
        theme={theme}
        words={words}
        menu={menu}
        title={untitled(shown)}
        footer={
          <>
            <SiteFooter legal={found.draft.legal} />
            {/* Room under the footer, so the badge never covers it. */}
            <div aria-hidden className="h-20" />
          </>
        }
      />
    );
  }

  return (
    <>
      <iframe
        src={pageHref(here, at)}
        sandbox={SHOWCASE_FRAME.sandbox}
        title={WORDS.frameTitle}
        data-showcase-frame
        className="fixed inset-0 block h-dvh w-full border-0 bg-white"
      />
      {/* The bottom of the screen: the badge and its buttons, and under them
          an example's cookie banner, so the banner never covers them. The
          stack itself lets presses through to the page. */}
      <div
        data-showcase-foot
        className="pointer-events-none fixed inset-x-0 bottom-0 z-50 flex flex-col"
      >
        <div
          data-showcase-banner
          // Above the menu, which a phone has at the bottom of the page.
          className={cn(
            'group pointer-events-auto mr-3 mb-3 flex max-w-[calc(100vw-1.5rem)] flex-col items-end self-end sm:mr-5 sm:mb-5',
            menu && 'max-sm:mb-19'
          )}
        >
          <div
            id="showcase-details"
            data-showcase-details
            className="bg-lv-surface text-lv-text border-lv-accent text-app-small rounded-app-xl shadow-app-lg mb-2 hidden w-80 max-w-[calc(100vw-1.5rem)] flex-col gap-3 border p-4 group-hover:flex group-has-[details[open]]:flex"
          >
            <p className="m-0 font-semibold">
              {words.madeFor(showcaseName(found.account))}
            </p>
            <p className="m-0">{words.notRunBy}</p>
            {found.permanent ? (
              // Anyone may start their own page as a copy of an example, made
              // at once (#1110), keeping the visit's utm tags and ref.
              <a
                href={quickCopyHref(token, query)}
                data-showcase-copy
                className={buttonClasses('primary')}
              >
                {WORDS.permanent.copy}
              </a>
            ) : (
              <>
                <form
                  action="/api/showcase/claim"
                  method="post"
                  className="flex flex-col gap-2"
                >
                  <input type="hidden" name="token" value={token} />
                  <span>{WORDS.claimAsk}</span>
                  <button type="submit" className={buttonClasses('primary')}>
                    {WORDS.claim}
                  </button>
                </form>
                {/* Asks first: nothing is recorded until they say yes. */}
                <p className="m-0 flex flex-wrap items-center gap-x-2">
                  <span>{WORDS.removeAsk}</span>
                  <a
                    href={`${here}?remove=1`}
                    rel="nofollow"
                    className="text-lv-link font-semibold underline underline-offset-4"
                  >
                    {WORDS.remove}
                  </a>
                </p>
              </>
            )}
          </div>
          {/* On an example, the way to make one's own is always in view,
              beside the badge (owner, 20 Dec 2026): an ad's visitor shouldn't
              have to find it at the end of the page or behind the badge. */}
          <div className="flex flex-wrap items-center justify-end gap-2">
            {found.permanent ? (
              <a
                href={quickCopyHref(token, query)}
                data-showcase-make
                className={`${buttonClasses('primary')} shadow-app-lg`}
              >
                {WORDS.permanent.copy}
              </a>
            ) : null}
            <details>
              <summary
                aria-controls="showcase-details"
                className="bg-lv-accent text-lv-on-accent ring-lv-on-accent/20 focus-visible:outline-lv-focus shadow-app-lg flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-full px-4 text-sm font-semibold ring-2 focus-visible:outline-2 focus-visible:outline-offset-2 [&::-webkit-details-marker]:hidden"
              >
                <span
                  aria-hidden
                  className="border-lv-on-accent grid size-5 place-items-center rounded-full border text-xs leading-none"
                >
                  i
                </span>
                {words.badge}
              </summary>
            </details>
          </div>
        </div>
        {/* An example's visitors are counted like the rest of the app's; a
            showcase made for someone who hasn't said yes loads no tags. */}
        {found.permanent ? (
          <div className="pointer-events-auto">
            <ShowcaseTags />
          </div>
        ) : null}
      </div>
    </>
  );
}
