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
import { cn } from '@levuche/kit';
import { ArrowLeftIcon, CloseIcon } from '@/components/app-icons';
import { Skeleton, useSkeleton } from '@/components/app-ui/loading';
import { HelpMarkdown } from '@/components/help-markdown';
import { HelpSearch } from '@/components/help-search';
import { buttonClasses } from '@/lib/button';
import type { Guide, GuideTitle } from '@/lib/help';
import { Tip } from '@/components/app-ui/tooltip';

/** What the panel shows: the list of guides, or one guide. */
type View = { guide?: string; hash?: string };

type HelpPanel = {
  /** Every guide's address and title; the guides come when Help opens. */
  guides: readonly GuideTitle[];
  /**
   * Opens the panel on a guide, or on the list with no slug. `place` is a
   * heading's id in that guide, to open it there.
   */
  openHelp: (guide?: string, from?: HTMLElement | null, place?: string) => void;
  /** Fetches the guides ahead, for a pointer on its way to a Help link. */
  fetchGuides: () => void;
};

const HelpPanelContext = createContext<HelpPanel | null>(null);

/** The panel's controls, or null outside the signed-in app. */
export const useHelpPanel = () => useContext(HelpPanelContext);

/** A side panel from this width up, as Tailwind's `lg`; a sheet below it. */
const SIDE_PANEL = '(min-width: 64rem)';

/** /help, or /help/<slug> with an optional #place, as a view. */
function helpView(href: string, guides: readonly GuideTitle[]): View | null {
  const match = /^\/help(?:\/([a-z0-9-]+))?\/?(#[A-Za-z0-9_-]+)?$/.exec(href);
  if (!match) return null;
  const [, slug, hash] = match;
  if (!slug) return {};
  return guides.some((guide) => guide.slug === slug)
    ? { guide: slug, hash }
    : null;
}

/**
 * Takes `inert` off what holds the panel, so it can be used over a sheet that
 * made the page around it inert. Answers how to put it back as the sheet had
 * it, which does nothing once the sheet has closed too.
 */
function liftInert(panel: HTMLElement, sheet: HTMLDialogElement) {
  const lifted: HTMLElement[] = [];
  for (let one = panel.parentElement; one; one = one.parentElement)
    if (one.inert) {
      one.inert = false;
      lifted.push(one);
    }
  return () => {
    if (sheet.open) for (const one of lifted) one.inert = true;
  };
}

/** The guides, fetched once and kept while the app is open. */
let fetched: Promise<Guide[]> | null = null;

/**
 * Every guide, from /help/guides.json. About 50 KB on the wire, which used to
 * travel with every screen, opened or not. A failed try isn't kept, so the
 * next one asks again.
 */
function readGuides(): Promise<Guide[]> {
  fetched ??= fetch('/help/guides.json')
    .then((response) => {
      if (!response.ok)
        throw new Error(`The guides answered ${response.status}`);
      return response.json() as Promise<Guide[]>;
    })
    .catch((error: unknown) => {
      fetched = null;
      throw error;
    });
  return fetched;
}

/**
 * Help that opens in place (#37), over the screen the creator is on, so
 * reading a guide never takes them away from their work. On a computer
 * it's a side panel at the right, and the screen beside it still works;
 * on a phone it's a sheet over the whole screen. Both close with the
 * close button or Escape, and give the keyboard back to what opened them.
 *
 * Opened from inside a dialog, as a product's or an order's sheet (#1040),
 * it's modal and over that sheet, which stays as it was under it. A
 * FormSheet makes the page around it inert, this panel with it, and Chromium
 * keeps even a modal dialog dead there. So the panel lifts that while it's
 * open (a modal dialog blocks everything else by itself) and puts it back.
 *
 * Links to other guides open in the panel too; a link to a screen in the
 * app goes there and closes the panel. /help and /help/<slug> stay as
 * pages, for a new tab and for anyone signed out.
 *
 * `guides` is their names alone; what they say is fetched when the panel
 * first opens (readGuides), and the panel says when that fails.
 */
export function HelpPanelProvider({
  guides,
  children,
}: {
  guides: readonly GuideTitle[];
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  /** Makes the page around the sheet inert again (liftInert). */
  const putBack = useRef<(() => void) | null>(null);
  const [view, setView] = useState<View | null>(null);
  const [full, setFull] = useState<Guide[] | null>(null);
  const [failed, setFailed] = useState(false);
  /** Opened from a sheet, so it's over that sheet rather than beside it. */
  const [over, setOver] = useState(false);

  const load = useCallback(() => {
    setFailed(false);
    readGuides().then(setFull, () => setFailed(true));
  }, []);
  // Ahead of the press, so a failure is nobody's news yet.
  const fetchGuides = useCallback(
    () => void readGuides().catch(() => undefined),
    []
  );

  const openHelp = useCallback(
    (guide?: string, from?: HTMLElement | null, place?: string) => {
      const element = dialog.current;
      if (!element) return;
      if (from) opener.current = from;
      const sheet = from?.closest('dialog');
      const onSheet = Boolean(sheet && sheet !== element);
      setOver(onSheet);
      load();
      setView(guide && place ? { guide, hash: `#${place}` } : { guide });
      // Left open beside the screen, it's under the sheet: open it again.
      if (onSheet && element.open && !element.matches(':modal'))
        element.close();
      if (sheet && onSheet && !element.open)
        putBack.current = liftInert(element, sheet);
      if (!element.open) {
        if (!onSheet && window.matchMedia(SIDE_PANEL).matches) element.show();
        else element.showModal();
      }
    },
    [load]
  );

  const close = useCallback(() => dialog.current?.close(), []);

  // Each new view has its title read out.
  useEffect(() => {
    if (view) heading.current?.focus({ preventScroll: true });
  }, [view]);

  // It starts at its top, or at the place a link pointed to, once the guide
  // is there to have places.
  useEffect(() => {
    if (!view) return;
    const target = view.hash
      ? body.current?.querySelector<HTMLElement>(
          `[id="${CSS.escape(view.hash.slice(1))}"]`
        )
      : null;
    if (target) target.scrollIntoView({ block: 'start' });
    else body.current?.scrollTo({ top: 0 });
  }, [view, full]);

  const guide = view?.guide
    ? guides.find((one) => one.slug === view.guide)
    : undefined;
  const words = guide && full?.find((one) => one.slug === guide.slug);
  const waiting = view !== null && !full && !failed;
  const skeleton = useSkeleton(waiting);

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
    } else if (href.startsWith('/')) {
      // A sheet under it may hold words that aren't saved yet.
      if (over) {
        event.preventDefault();
        window.open(href, '_blank', 'noopener');
      } else close();
    }
  };

  const value = useMemo(
    () => ({ guides, openHelp, fetchGuides }),
    [guides, openHelp, fetchGuides]
  );

  return (
    <HelpPanelContext.Provider value={value}>
      {children}
      <dialog
        ref={dialog}
        aria-labelledby="help-panel-title"
        data-help-panel
        onClose={(event) => {
          // Closed only to open again over a sheet.
          if (event.currentTarget.open) return;
          setView(null);
          putBack.current?.();
          putBack.current = null;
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
        onClick={(event) => {
          // A press on the shade lands on the dialog itself.
          if (over && event.target === event.currentTarget) close();
        }}
        data-over-sheet={over || undefined}
        className={cn(
          'font-app bg-lv-surface text-lv-text text-app-body border-lv-line backdrop:bg-lv-overlay lg:shadow-app-lg ease-app-out open:ease-app-drawer fixed inset-0 z-(--lv-z-sheet) m-0 h-dvh max-h-none w-full max-w-none overscroll-contain p-0 transition-[opacity,translate,display,overlay] transition-discrete duration-(--lv-duration-base) not-open:translate-y-6 not-open:opacity-0 open:flex open:flex-col open:duration-(--lv-duration-slow) motion-reduce:translate-0! lg:right-0 lg:left-auto lg:w-[25rem] lg:border-s lg:not-open:translate-x-6 lg:not-open:translate-y-0 starting:open:translate-y-6 starting:open:opacity-0 lg:starting:open:translate-x-6 lg:starting:open:translate-y-0',
          over
            ? 'lg:top-0'
            : 'lg:top-app-topbar lg:h-[calc(100dvh-var(--spacing-app-topbar))]'
        )}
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
          {view && failed ? (
            <div role="alert" className="flex flex-col items-start gap-3">
              <p className="m-0">
                The guides didn’t load. Check your connection and try again.
              </p>
              <button
                type="button"
                onClick={() => {
                  load();
                  heading.current?.focus({ preventScroll: true });
                }}
                className={buttonClasses('outline')}
              >
                Try again
              </button>
            </div>
          ) : view && !full ? (
            <GuidesWaiting shown={skeleton} />
          ) : view && guide && words ? (
            <article
              aria-labelledby="help-panel-title"
              className="flex flex-col gap-4"
              data-guide={guide.slug}
            >
              <HelpMarkdown blocks={words.blocks} headingLevel={3} />
            </article>
          ) : view && full ? (
            <HelpSearch guides={full} initialQuery="" inPanel />
          ) : null}
        </div>
      </dialog>
    </HelpPanelContext.Provider>
  );
}

/** The panel while its guides are on their way: lines where words will be. */
function GuidesWaiting({ shown }: { shown: boolean }) {
  return (
    <div data-help-waiting className="flex flex-col gap-3">
      <p role="status" className="sr-only">
        Getting the guides…
      </p>
      {shown
        ? ['w-full', 'w-11/12', 'w-4/5', 'w-full', 'w-2/3'].map((width, i) => (
            <Skeleton key={i} className={`h-4 ${width}`} />
          ))
        : null}
    </div>
  );
}
