import { cn, overlayOpener, SiteOverlay, usePageLocale } from '@levuche/ui';
import type { MenuLink, SiteMenuContent, SiteMenuStyle } from '@/lib/site-menu';
import { visitorWords, type VisitorWords } from '@/lib/visitor-words';

/** How many names show before the rest go under More: phones and tablets. */
const FEW = 4;
/** The same where the bar is wide. */
const MANY = 6;

const MORE_ID = 'site-pages';

/**
 * The menu between a site's pages (#6), in the style its creator picked in
 * the Design tab. Whichever it is, it's plain links and the browser's own
 * dialog, so it works on creator pages, which run no script, and
 * `data-page-menu` names the style.
 */
export function SiteMenu({
  look,
  ...menu
}: SiteMenuContent & { look: SiteMenuStyle }) {
  return look === 'index' ? (
    <IndexMenu {...menu} />
  ) : look === 'side' ? (
    <SideMenu {...menu} />
  ) : (
    <ShelfMenu {...menu} />
  );
}

/**
 * The first thing the Tab key reaches on a page with a menu, out of sight
 * until then: a jump past the menu to the page's own <main> (`to`), so
 * nobody has to press Tab through every page's name on every page.
 */
export function SkipLink({ to }: { to: string }) {
  const words = visitorWords(usePageLocale());
  return (
    <a
      href={`#${to}`}
      data-skip-link=""
      className="bg-site-text text-site-bg fixed start-4 top-4 z-50 flex min-h-11 items-center rounded-full px-5 text-base font-bold no-underline not-focus:sr-only"
    >
      {words.skipToContent}
    </a>
  );
}

/**
 * How far a page inside another is set in under it. Two steps at most, so a
 * long name keeps its room.
 */
const setIn = ({ depth }: MenuLink) =>
  depth === 0 ? undefined : { paddingInlineStart: `${Math.min(depth, 2)}rem` };

/** The creator's name and photo, which lead Home in every menu. */
function HomeLink({
  name,
  photo,
  home,
  className,
  nameClass,
}: Pick<SiteMenuContent, 'name' | 'photo' | 'home'> & {
  className?: string;
  /** In place of cutting a long name to one line. */
  nameClass?: string;
}) {
  return (
    <a
      href={home.href}
      aria-current={home.current ? 'page' : undefined}
      className={cn(
        'text-site-text flex min-h-14 min-w-0 items-center gap-2.5 text-lg leading-tight font-bold no-underline',
        className
      )}
      style={{ fontFamily: 'var(--site-heading-font, inherit)' }}
    >
      {photo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={photo}
          alt=""
          width={40}
          height={40}
          className="size-10 shrink-0 rounded-full object-cover"
        />
      ) : null}
      <span className={cn('min-w-0', nameClass ?? 'truncate')}>{name}</span>
    </a>
  );
}

/**
 * Big index: one button, in view on every screen, that opens every page in
 * the creator's own large letters (SiteMenuSheet).
 */
function IndexMenu({ name, photo, home }: SiteMenuContent) {
  const words = visitorWords(usePageLocale());
  return (
    <header
      data-page-menu="index"
      className="bg-site-bg border-site-border sticky top-0 z-30 -mx-4 -mt-6 mb-6 border-b sm:-mx-6 sm:-mt-10 sm:mb-8"
    >
      <div className="mx-auto flex w-full max-w-[calc(var(--site-page-width,72rem)+3rem)] items-center gap-4 px-4 sm:min-h-18 sm:px-6">
        <HomeLink name={name} photo={photo} home={home} className="me-auto" />
        <nav aria-label={words.menuPages} className="shrink-0">
          <button
            type="button"
            {...overlayOpener(MORE_ID)}
            className="bg-site-text text-site-bg flex min-h-11 cursor-pointer items-center gap-2 rounded-full border-0 px-5 [font-family:inherit] text-base font-bold"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              className="size-5 fill-none stroke-current [stroke-width:2.5] [stroke-linecap:round]"
            >
              <path d="M4 8h16M4 16h16" />
            </svg>
            {words.menuPages}
          </button>
        </nav>
      </div>
    </header>
  );
}

/** A name shown whole beside the page, on as many lines as it needs. */
const WHOLE =
  'max-lg:truncate lg:[overflow-wrap:anywhere] lg:whitespace-normal';

/** setIn beside the page; on a smaller screen the names are pills. */
const SET_IN = ['', 'lg:ms-4', 'lg:ms-8'];

/**
 * Side: the names beside the page on a computer, in view while it scrolls,
 * and wrapped under the creator's name on a smaller screen. Every name shows
 * at every width, so there's no More. CreatorPage leaves the room for it.
 * There a long name takes as many lines as it needs, and a page inside
 * another is set in under it.
 */
function SideMenu({ name, photo, home, pages }: SiteMenuContent) {
  const words = visitorWords(usePageLocale());
  return (
    <header
      data-page-menu="side"
      className="border-site-border mb-6 border-b pb-4 lg:absolute lg:inset-y-0 lg:start-0 lg:mb-0 lg:w-60 lg:border-e lg:border-b-0 lg:pb-0"
    >
      <div className="flex flex-col gap-2 lg:sticky lg:top-0 lg:max-h-dvh lg:gap-6 lg:overflow-y-auto lg:px-6 lg:pt-10 lg:pb-20">
        <HomeLink name={name} photo={photo} home={home} nameClass={WHOLE} />
        <nav
          aria-label={words.menuPages}
          className="flex flex-wrap gap-2 lg:flex-col lg:gap-1"
        >
          {[home, ...pages].map((page) => (
            <a
              key={page.href}
              href={page.href}
              data-menu-depth={page.depth || undefined}
              aria-current={page.current ? 'page' : undefined}
              className={cn(
                'border-site-border flex min-h-11 max-w-full min-w-0 flex-col justify-center rounded-full border px-4 text-base leading-tight font-bold no-underline hover:underline lg:rounded-lg lg:border-transparent lg:px-3 lg:py-2 lg:text-lg',
                SET_IN[Math.min(page.depth, 2)],
                page.current ? 'bg-site-text text-site-bg' : 'text-site-text'
              )}
            >
              <Words
                title={page.title}
                fact={factWords(page, words)}
                titleClass={WHOLE}
                factClass="max-lg:hidden"
              />
            </a>
          ))}
        </nav>
      </div>
    </header>
  );
}

/**
 * Shelf, the menu a site starts with: the names in a bar on top,
 * and on a phone at the bottom, by the thumb. Under each name is a fact
 * from the page itself (pageFact). Its presses aren't pinged: the page it
 * opens counts as a view from this site (`internal`).
 *
 * It sits inside CreatorTheme, first, and takes the page's own colours and
 * fonts: the page's on top, turned round at the bottom of a phone so it
 * stands apart from what scrolls under it.
 */
function ShelfMenu({ name, photo, home, pages }: SiteMenuContent) {
  const words = visitorWords(usePageLocale());
  const few = pages.length <= FEW;
  // With More there, it takes the last place.
  const onPhone = few ? FEW : FEW - 1;
  // The open page may be under More, which then says so: at every width
  // when it's past the wide bar's names too, else only below that.
  const open = pages.findIndex((page) => page.current);
  const under = open >= onPhone;
  return (
    <header
      data-page-menu="shelf"
      className="bg-site-bg border-site-border z-30 -mx-4 -mt-6 mb-6 border-b sm:sticky sm:top-0 sm:-mx-6 sm:-mt-10 sm:mb-8"
    >
      <div className="mx-auto flex w-full max-w-[calc(var(--site-page-width,72rem)+3rem)] items-stretch gap-4 px-4 sm:min-h-18 sm:px-6">
        <HomeLink name={name} photo={photo} home={home} className="me-auto" />
        <nav
          aria-label={words.menuPages}
          className="max-sm:bg-site-text max-sm:text-site-bg flex shrink-0 items-stretch max-sm:fixed max-sm:inset-x-0 max-sm:bottom-0 max-sm:z-30 max-sm:gap-1 max-sm:p-1.5 max-sm:pb-[max(0.375rem,env(safe-area-inset-bottom))]"
        >
          <a
            href={home.href}
            aria-current={home.current ? 'page' : undefined}
            aria-label={home.title}
            className={cn(place(home.current), 'max-w-14 sm:hidden')}
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              className="size-6 fill-none stroke-current [stroke-width:2] [stroke-linecap:round] [stroke-linejoin:round]"
            >
              <path d="M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z" />
            </svg>
          </a>
          {pages.slice(0, MANY).map((page, index) => (
            <a
              key={page.href}
              href={page.href}
              aria-current={page.current ? 'page' : undefined}
              className={cn(
                place(page.current),
                index >= onPhone && 'max-lg:hidden'
              )}
            >
              <Words title={page.title} fact={factWords(page, words)} />
            </a>
          ))}
          {few ? null : (
            <button
              type="button"
              {...overlayOpener(MORE_ID)}
              className={cn(
                'bg-transparent',
                place(under),
                under && open < MANY && 'lg:bg-transparent lg:text-inherit',
                'cursor-pointer border-0 [font-family:inherit]',
                pages.length <= MANY && 'lg:hidden'
              )}
            >
              {words.menuMore}
            </button>
          )}
        </nav>
      </div>
    </header>
  );
}

/** A page's fact in the page's language. */
const factWords = ({ fact }: MenuLink, words: VisitorWords) =>
  typeof fact === 'number'
    ? `${fact} ${fact === 1 ? words.menuItem : words.menuItems}`
    : fact;

/**
 * Every page in one sheet, which Shelf's More opens and Big index's button;
 * nothing when the names all show already. It goes after the page, so its
 * title doesn't come before the page's own (#287).
 */
export function SiteMenuSheet({
  home,
  pages,
  look,
}: SiteMenuContent & { look: SiteMenuStyle }) {
  const words = visitorWords(usePageLocale());
  if (look === 'side' || (look === 'shelf' && pages.length <= FEW)) return null;
  const big = look === 'index';
  return (
    <SiteOverlay
      overlay={{
        id: MORE_ID,
        target: `#${MORE_ID}`,
        kind: 'sheet',
        title: words.menuPages,
      }}
    >
      <ul className="m-0 flex list-none flex-col p-0 px-4 pb-6">
        {[home, ...pages].map((page) => {
          const fact = factWords(page, words);
          return (
            <li
              key={page.href}
              data-menu-depth={page.depth || undefined}
              className="border-site-border border-t"
              style={setIn(page)}
            >
              <a
                href={page.href}
                aria-current={page.current ? 'page' : undefined}
                className={cn(
                  'text-site-text flex min-h-14 items-center justify-between gap-4 py-2 font-bold no-underline hover:underline aria-[current=page]:underline',
                  big ? 'text-3xl leading-tight sm:text-4xl' : 'text-xl'
                )}
                style={{ fontFamily: 'var(--site-heading-font, inherit)' }}
              >
                <span className="min-w-0 [overflow-wrap:anywhere]">
                  {page.title}
                </span>{' '}
                {fact ? (
                  <span className="text-site-text-2 shrink-0 text-sm font-normal">
                    {fact}
                  </span>
                ) : null}
              </a>
            </li>
          );
        })}
      </ul>
    </SiteOverlay>
  );
}

/** One place in the bar: turned round when it's the page that's open. */
const place = (current: boolean) =>
  cn(
    'flex min-h-13 min-w-0 flex-col items-center justify-center px-1 text-center text-sm leading-tight font-bold text-inherit no-underline hover:underline max-sm:flex-1 max-sm:rounded-lg max-sm:outline-offset-[-4px] max-sm:focus-visible:outline-current! sm:max-w-44 sm:px-4 sm:text-base',
    current &&
      'max-sm:bg-site-bg max-sm:text-site-text sm:bg-site-text sm:text-site-bg'
  );

function Words({
  title,
  fact,
  titleClass,
  factClass,
}: {
  title: string;
  fact: string | null;
  titleClass?: string;
  factClass?: string;
}) {
  return (
    <>
      <span className={cn('max-w-full', titleClass ?? 'truncate')}>
        {title}
      </span>{' '}
      {fact ? (
        <span
          className={cn(
            'max-w-full truncate text-xs font-normal sm:text-sm',
            factClass
          )}
        >
          {fact}
        </span>
      ) : null}
    </>
  );
}
