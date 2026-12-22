'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { ArrowLeftIcon, CloseIcon } from '@/components/app-icons';
import { HelpMarkdown } from '@/components/help-markdown';
import { HelpSearch } from '@/components/help-search';
import { buttonClasses } from '@/lib/button';
import type { Guide, GuideEntry } from '@/lib/help';
import { Tip } from '@/components/app-ui/tooltip';

/** What the panel shows: the list of guides, or one guide. */
type View = { guide?: string; hash?: string };

type HelpPanel = {
  guides: readonly Guide[];
  /**
   * Opens the panel on a guide, or on the list with no slug. `place` is a
   * heading's id in that guide, to open it there.
   */
  openHelp: (guide?: string, from?: HTMLElement | null, place?: string) => void;
};

const HelpPanelContext = createContext<HelpPanel | null>(null);

/** The panel's controls, or null outside the signed-in app. */
export const useHelpPanel = () => useContext(HelpPanelContext);

/** A side panel from this width up, as Tailwind's `lg`; a sheet below it. */
const SIDE_PANEL = '(min-width: 64rem)';

/** /help, or /help/<slug> with an optional #place, as a view. */
function helpView(href: string, guides: readonly Guide[]): View | null {
  const match = /^\/help(?:\/([a-z0-9-]+))?\/?(#[A-Za-z0-9_-]+)?$/.exec(href);
  if (!match) return null;
  const [, slug, hash] = match;
  if (!slug) return {};
  return guides.some((guide) => guide.slug === slug)
    ? { guide: slug, hash }
    : null;
}

/**
 * Help that opens in place (#37), over the screen the creator is on, so
 * reading a guide never takes them away from their work. On a computer
 * it's a side panel at the right, and the screen beside it still works;
 * on a phone it's a sheet over the whole screen. Both close with the
 * close button or Escape, and give the keyboard back to what opened them.
 *
 * Links to other guides open in the panel too; a link to a screen in the
 * app goes there and closes the panel. /help and /help/<slug> stay as
 * pages, for a new tab and for anyone signed out.
 */
export function HelpPanelProvider({
  guides,
  children,
}: {
  guides: readonly Guide[];
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const [view, setView] = useState<View | null>(null);

  const entries: GuideEntry[] = useMemo(
    () =>
      guides.map(({ slug, title, summary, headings, body }) => ({
        slug,
        title,
        summary,
        headings,
        body,
      })),
    [guides]
  );

  const openHelp = useCallback(
    (guide?: string, from?: HTMLElement | null, place?: string) => {
      const element = dialog.current;
      if (!element) return;
      if (from) opener.current = from;
      setView(guide && place ? { guide, hash: `#${place}` } : { guide });
      if (!element.open) {
        if (window.matchMedia(SIDE_PANEL).matches) element.show();
        else element.showModal();
      }
    },
    []
  );

  const close = useCallback(() => dialog.current?.close(), []);

  // Each new view starts at its top with its title read out, or at the
  // place a link pointed to.
  useEffect(() => {
    if (!view) return;
    const target = view.hash
      ? body.current?.querySelector<HTMLElement>(
          `[id="${CSS.escape(view.hash.slice(1))}"]`
        )
      : null;
    if (target) target.scrollIntoView({ block: 'start' });
    else body.current?.scrollTo({ top: 0 });
    heading.current?.focus({ preventScroll: true });
  }, [view]);

  const guide = view?.guide
    ? guides.find((one) => one.slug === view.guide)
    : undefined;

  // Guide links stay in the panel; links to a screen go there and close it.
  // On the way down (capture), before next/link's own click handler, which
  // would otherwise take the guide's address as a page to go to.
  const followLink = (event: MouseEvent<HTMLElement>) => {
    if (
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    const link = (event.target as HTMLElement).closest('a');
    const href = link?.getAttribute('href');
    if (!href || href.startsWith('#') || link?.target) return;
    const next = helpView(href, guides);
    // "See all guides" under an empty search clears the search itself.
    if (next && !next.guide && !guide) return;
    if (next) {
      event.preventDefault();
      setView(next);
    } else if (href.startsWith('/')) close();
  };

  const value = useMemo(() => ({ guides, openHelp }), [guides, openHelp]);

  return (
    <HelpPanelContext.Provider value={value}>
      {children}
      <dialog
        ref={dialog}
        aria-labelledby="help-panel-title"
        data-help-panel
        onClose={() => {
          setView(null);
          const back = opener.current;
          opener.current = null;
          if (back?.isConnected) back.focus();
        }}
        onKeyDown={(event) => {
          // A modal sheet closes on Escape by itself; the side panel
          // doesn't, so it closes here, from anywhere inside it.
          if (event.key === 'Escape' && !event.defaultPrevented) {
            event.preventDefault();
            close();
          }
        }}
        className="font-app bg-lv-surface text-lv-text text-app-body border-lv-line backdrop:bg-lv-overlay lg:top-app-topbar lg:shadow-app-lg ease-app-out open:ease-app-drawer fixed inset-0 z-(--lv-z-sheet) m-0 h-dvh max-h-none w-full max-w-none overscroll-contain p-0 transition-[opacity,translate,display,overlay] transition-discrete duration-(--lv-duration-base) not-open:translate-y-6 not-open:opacity-0 open:flex open:flex-col open:duration-(--lv-duration-slow) motion-reduce:translate-0! lg:right-0 lg:left-auto lg:h-[calc(100dvh-var(--spacing-app-topbar))] lg:w-[25rem] lg:border-s lg:not-open:translate-x-6 lg:not-open:translate-y-0 starting:open:translate-y-6 starting:open:opacity-0 lg:starting:open:translate-x-6 lg:starting:open:translate-y-0"
      >
        <div className="border-lv-line h-app-topbar flex shrink-0 items-center gap-2 border-b px-3">
          {guide ? (
            <button
              type="button"
              onClick={() => setView({})}
              className={buttonClasses('quiet', '-ms-1 shrink-0')}
            >
              <ArrowLeftIcon size={16} />
              All guides
            </button>
          ) : null}
          <span className="flex-1" />
          <Tip whenWordsHidden>
            <button
              type="button"
              onClick={close}
              aria-label="Close help"
              className={buttonClasses('quiet', 'shrink-0')}
            >
              <CloseIcon />
              <span className="max-lg:sr-only" data-tip-words>
                Close
              </span>
            </button>
          </Tip>
        </div>
        <div
          ref={body}
          onClickCapture={followLink}
          className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-5 lg:px-5"
        >
          <h2
            ref={heading}
            id="help-panel-title"
            tabIndex={-1}
            className="font-app-display text-app-title m-0 focus:outline-none"
          >
            {guide ? guide.title : 'Help'}
          </h2>
          {view && guide ? (
            <article
              aria-labelledby="help-panel-title"
              className="flex flex-col gap-4"
              data-guide={guide.slug}
            >
              <HelpMarkdown blocks={guide.blocks} headingLevel={3} />
            </article>
          ) : view ? (
            <HelpSearch guides={entries} initialQuery="" inPanel />
          ) : null}
        </div>
      </dialog>
    </HelpPanelContext.Provider>
  );
}
