'use client';

import {
  type BlockKind,
  type BlockSize,
  fitLayout,
  limitsFor,
  type GridRowMode,
  type PageLayouts,
} from '@levuche/ui';
import {
  type KeyboardEvent,
  type PointerEvent,
  useId,
  useRef,
  useState,
} from 'react';
import {
  type ArrangeScreen,
  type Nudge,
  type Place,
  nudge,
  placeBelow,
  placeSection,
  placeWords,
  samePlaces,
  type TileSize,
  tileSizes,
} from '@/lib/arrange';
import { buttonClasses } from '@/lib/button';
import {
  besideLayouts,
  DESKTOP_PAGE_WIDTH,
  profileOnTop,
} from '@/lib/page-layout';

/** A section as the board shows it. */
export interface ArrangeSection {
  id: string;
  kind: BlockKind;
  side?: boolean;
  /** Its own sizes over its kind's, in the form its settings pick (blockGridSize). */
  size?: Partial<BlockSize>;
  /** The kind of section, as "Social card". */
  name: string;
  /** What this one holds, as "YouTube · @handle", to tell it from the next (#531). */
  holds?: string;
  /** A picture it already shows, drawn small. */
  picture?: string;
}

const SIZE_NAMES: Record<TileSize, string> = {
  small: 'Small',
  wide: 'Wide',
  tall: 'Tall',
  large: 'Large',
};

const SCREEN_NAMES: Record<ArrangeScreen, string> = {
  phone: 'Phone',
  tablet: 'Tablet',
  desktop: 'Computer',
};

/** A row on the board, and the space between rows and columns, in px. */
const ROW = 40;
const GAP = 8;

const KEYS: Record<string, Nudge> = {
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowUp: 'up',
  ArrowDown: 'down',
};
const SIZE_KEYS: Record<string, Nudge> = {
  ArrowLeft: 'narrower',
  ArrowRight: 'wider',
  ArrowUp: 'shorter',
  ArrowDown: 'taller',
};

/** Where each section sits on `screen`: the saved one made safe, or the starting one. */
export function placesOn(
  sections: readonly ArrangeSection[],
  layouts: PageLayouts,
  screen: ArrangeScreen,
  // The page's rows (Design): with even rows a short card can be one row
  // on a tablet (ui#281).
  rows: GridRowMode = 'auto'
): Place[] {
  const specs = sections.map(({ id, kind, side, size }) => ({
    i: id,
    kind,
    side,
    size,
  }));
  const saved = layouts[screen];
  return saved
    ? fitLayout(saved, specs, screen, rows)
    : (besideLayouts(specs)[screen] ?? []);
}

/** A section just added after another one, and whether it's a copy of it. */
export interface AddedSection {
  after: string;
  copy: boolean;
}

/**
 * A screen the creator arranged, with the sections just added put in place
 * (#9, #12): each one right below the section it was added after, a copy as
 * big as its original and anything else at its kind's usual size. Null when
 * the screen has no arrangement of its own (the grid's places every section
 * already) or nothing on it is new.
 */
export function placeAdded(
  sections: readonly ArrangeSection[],
  layouts: PageLayouts,
  screen: ArrangeScreen,
  added: ReadonlyMap<string, AddedSection>,
  rows: GridRowMode = 'auto'
): Place[] | null {
  const saved = layouts[screen];
  if (!saved) return null;
  const there = new Set(saved.map((item) => item.i));
  const fresh = sections.filter(
    (section) => added.has(section.id) && !there.has(section.id)
  );
  if (fresh.length === 0) return null;
  // The grid puts each new one at the bottom, at its usual size.
  let places = placesOn(sections, layouts, screen, rows);
  for (const section of fresh) {
    const { after, copy } = added.get(section.id) as AddedSection;
    const usual = places.find((item) => item.i === section.id);
    if (!usual) continue;
    const original = copy && places.find((item) => item.i === after);
    const { minW, maxW, minH, maxH } = limitsFor(
      section.kind,
      screen,
      section.size,
      rows
    );
    const size = original
      ? {
          w: Math.min(Math.max(original.w, minW), maxW),
          h: Math.min(Math.max(original.h, minH), maxH),
        }
      : {};
    places = placeBelow(places, { ...usual, ...size }, after);
  }
  return places;
}

type Drag = {
  id: string;
  /** Moving the whole section, or pulling its corner. */
  how: 'move' | 'size';
  from: { x: number; y: number };
  base: Place[];
  /** One column and one row, with the space after it, in px. */
  step: { x: number; y: number };
  moved: boolean;
};

/**
 * Arranging the page's sections on the grid (#9), one screen at a time:
 * drag a section to move it, pull its corner to resize it, or use the
 * arrow keys (with Shift to resize). Sections rise to close any gap
 * (src/lib/arrange.ts), and each one keeps to the sizes its kind allows.
 * Every change goes to `onChange`, with null for "back to the starting
 * arrangement"; undo and redo go back through what was done here.
 */
export function ArrangeBoard({
  sections,
  layouts,
  screen,
  onScreen,
  onChange,
  onDone,
  pageWidth,
  rows = 'auto',
}: {
  sections: readonly ArrangeSection[];
  layouts: PageLayouts;
  screen: ArrangeScreen;
  onScreen: (screen: ArrangeScreen) => void;
  onChange: (screen: ArrangeScreen, places: Place[] | null) => void;
  onDone: () => void;
  /** The page's width in px (Design), to say when a computer's arrangement can't show. */
  pageWidth?: number;
  /** The page's rows (Design), for each section's smallest height. */
  rows?: GridRowMode;
}) {
  const id = useId();
  const board = useRef<HTMLDivElement>(null);
  const [said, setSaid] = useState('');
  const [chosen, setChosen] = useState<string | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [dragged, setDragged] = useState<Place[] | null>(null);
  const [history, setHistory] = useState<
    Record<ArrangeScreen, { back: (Place[] | null)[]; on: (Place[] | null)[] }>
  >({
    phone: { back: [], on: [] },
    tablet: { back: [], on: [] },
    desktop: { back: [], on: [] },
  });

  const saved = layouts[screen] ? (layouts[screen] as Place[]) : null;
  const places = dragged ?? placesOn(sections, layouts, screen, rows);
  const named = new Map(sections.map((section) => [section.id, section]));
  const limits = (sectionId: string) => {
    const section = named.get(sectionId);
    return limitsFor(section?.kind ?? 'card', screen, section?.size, rows);
  };
  const steps = history[screen];

  /** Keeps `next` as the screen's arrangement, so undo can take it back. */
  const keep = (next: Place[] | null, from: Place[] = places) => {
    if (next && samePlaces(next, from)) return false;
    setHistory((was) => ({
      ...was,
      [screen]: { back: [...was[screen].back, saved], on: [] },
    }));
    onChange(screen, next);
    return true;
  };

  const tell = (sectionId: string, all: Place[]) => {
    const place = all.find((item) => item.i === sectionId);
    const name = named.get(sectionId)?.name ?? 'Section';
    if (place) setSaid(placeWords(name, place));
  };

  const undo = () => {
    const back = steps.back.at(-1);
    if (back === undefined) return;
    setHistory((was) => ({
      ...was,
      [screen]: {
        back: was[screen].back.slice(0, -1),
        on: [saved, ...was[screen].on],
      },
    }));
    onChange(screen, back);
    setSaid('Undone.');
  };
  const redo = () => {
    const [next, ...rest] = steps.on;
    if (next === undefined) return;
    setHistory((was) => ({
      ...was,
      [screen]: { back: [...was[screen].back, saved], on: rest },
    }));
    onChange(screen, next);
    setSaid('Done again.');
  };

  const onKey = (
    event: KeyboardEvent<HTMLButtonElement>,
    sectionId: string
  ) => {
    const how = (event.shiftKey ? SIZE_KEYS : KEYS)[event.key];
    if (!how) return;
    event.preventDefault();
    const next = nudge(places, sectionId, how, limits(sectionId));
    if (keep(next)) tell(sectionId, next);
    else setSaid('It can’t go further that way.');
  };

  const onBoardKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
    const key = event.key.toLowerCase();
    if (key === 'z' && !event.shiftKey) undo();
    else if ((key === 'z' && event.shiftKey) || key === 'y') redo();
    else return;
    event.preventDefault();
  };

  const start = (
    event: PointerEvent<HTMLElement>,
    sectionId: string,
    how: Drag['how']
  ) => {
    if (event.button !== 0 || !board.current) return;
    const width = board.current.getBoundingClientRect().width;
    event.currentTarget.setPointerCapture(event.pointerId);
    setChosen(sectionId);
    setDrag({
      id: sectionId,
      how,
      from: { x: event.clientX, y: event.clientY },
      base: places,
      step: { x: (width + GAP) / 10, y: ROW + GAP },
      moved: false,
    });
    if (how === 'size') event.stopPropagation();
  };

  const move = (event: PointerEvent<HTMLElement>) => {
    if (!drag) return;
    const dx = (event.clientX - drag.from.x) / drag.step.x;
    const dy = (event.clientY - drag.from.y) / drag.step.y;
    if (!drag.moved && Math.hypot(dx, dy) < 0.25) return;
    const item = drag.base.find((place) => place.i === drag.id);
    if (!item) return;
    const to =
      drag.how === 'move'
        ? { x: item.x + Math.round(dx), y: item.y + dy }
        : { w: item.w + Math.round(dx), h: item.h + Math.round(dy) };
    setDrag({ ...drag, moved: true });
    setDragged(placeSection(drag.base, drag.id, to, limits(drag.id)));
  };

  const end = () => {
    if (!drag) return;
    if (drag.moved && dragged && keep(dragged, drag.base))
      tell(drag.id, dragged);
    setDrag(null);
    setDragged(null);
  };

  /**
   * The profile above the rest, centred (#534), on a tablet and a computer
   * at once: a phone already shows it first, full width. Each screen keeps
   * its own undo.
   */
  const specs = sections.map(({ id: i, kind, side, size }) => ({
    i,
    kind,
    side,
    size,
  }));
  const hasProfile = sections.some(
    (section) => section.side ?? section.kind === 'profile'
  );
  const onTop = () => {
    let changed = false;
    for (const on of ['tablet', 'desktop'] as const) {
      const next = profileOnTop(specs, on);
      const was = placesOn(sections, layouts, on, rows);
      if (samePlaces(next, was)) continue;
      changed = true;
      const before = layouts[on] ? (layouts[on] as Place[]) : null;
      setHistory((old) => ({
        ...old,
        [on]: { back: [...old[on].back, before], on: [] },
      }));
      onChange(on, next);
    }
    setSaid(
      changed
        ? 'Your profile is on top, on a tablet and a computer.'
        : 'Your profile is already on top.'
    );
  };
  // A page narrower than the computer's layout needs never shows it.
  const tooNarrow =
    screen === 'desktop' &&
    pageWidth !== undefined &&
    pageWidth < DESKTOP_PAGE_WIDTH;

  // The sizes the section last chosen can take with one press (#532).
  const picked = chosen ? places.find((item) => item.i === chosen) : undefined;
  const pickedName = chosen
    ? (named.get(chosen)?.holds ?? named.get(chosen)?.name)
    : undefined;
  const sizes = chosen && picked ? tileSizes(screen, limits(chosen)) : [];
  const resize = (to: { size: TileSize; w: number; h: number }) => {
    if (!chosen) return;
    const next = placeSection(
      places,
      chosen,
      { w: to.w, h: to.h },
      limits(chosen)
    );
    if (keep(next)) tell(chosen, next);
  };

  const boardRows = Math.max(
    8,
    places.reduce((bottom, item) => Math.max(bottom, item.y + item.h), 0) + 2
  );

  return (
    <div
      className="flex flex-col gap-3 p-3"
      data-arrange={screen}
      onKeyDown={onBoardKey}
    >
      <div className="flex flex-wrap items-center gap-2">
        <div
          role="group"
          aria-label="Arrange for"
          className="border-lv-line bg-lv-surface flex gap-0.5 rounded-full border p-0.5"
        >
          {(Object.keys(SCREEN_NAMES) as ArrangeScreen[]).map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={screen === key}
              className={buttonClasses(
                screen === key ? 'primary' : 'quiet',
                'border-0 px-3 shadow-none hover:shadow-none'
              )}
              onClick={() => onScreen(key)}
            >
              {SCREEN_NAMES[key]}
            </button>
          ))}
        </div>
        <button
          type="button"
          className={buttonClasses('quiet', 'px-3')}
          disabled={steps.back.length === 0}
          onClick={undo}
        >
          Undo
        </button>
        <button
          type="button"
          className={buttonClasses('quiet', 'px-3')}
          disabled={steps.on.length === 0}
          onClick={redo}
        >
          Redo
        </button>
        <button
          type="button"
          className={buttonClasses('quiet', 'px-3')}
          disabled={!saved}
          onClick={() => {
            if (keep(null)) setSaid('Back to the starting arrangement.');
          }}
        >
          Start over
        </button>
        {hasProfile ? (
          <button
            type="button"
            data-arrange-on-top
            className={buttonClasses('quiet', 'px-3')}
            onClick={onTop}
          >
            Profile on top
          </button>
        ) : null}
        <button
          type="button"
          className={buttonClasses('primary', 'ml-auto')}
          onClick={onDone}
        >
          Done
        </button>
      </div>
      <p id={`${id}-how`} className="text-lv-text-2 text-app-small m-0">
        Drag a section to move it, or its corner to resize it. With the
        keyboard, the arrow keys move the section you’re on, and Shift with them
        resizes it. Choose a section to give it a size with one press. Each
        screen keeps its own arrangement.
      </p>
      {tooNarrow ? (
        <p
          data-arrange-narrow
          className="border-lv-line bg-lv-surface rounded-app-lg text-app-small text-lv-text m-0 border p-3"
        >
          Visitors on a computer will see your Tablet arrangement, not this one:
          your page is {pageWidth} px wide, and a computer’s arrangement needs{' '}
          {DESKTOP_PAGE_WIDTH} px. Make it wider under Design, Page width, or
          arrange for Tablet.
        </p>
      ) : null}
      {picked && sizes.length > 0 ? (
        <div
          role="group"
          aria-label={`Size of ${pickedName}`}
          data-arrange-sizes
          className="flex flex-wrap items-center gap-2"
        >
          <span aria-hidden className="text-app-small text-lv-text-2">
            Size of <span className="font-semibold">{pickedName}</span>
          </span>
          {sizes.map((one) => (
            <button
              key={one.size}
              type="button"
              data-arrange-size={one.size}
              aria-pressed={picked.w === one.w && picked.h === one.h}
              className={buttonClasses(
                picked.w === one.w && picked.h === one.h ? 'primary' : 'quiet',
                'px-3'
              )}
              onClick={() => resize(one)}
            >
              {SIZE_NAMES[one.size]}
            </button>
          ))}
        </div>
      ) : null}
      <div
        ref={board}
        data-arrange-board
        className="relative grid grid-cols-10"
        style={{
          gap: GAP,
          gridTemplateRows: `repeat(${boardRows}, ${ROW}px)`,
        }}
      >
        {sections.map((section) => {
          const place = places.find((item) => item.i === section.id);
          if (!place) return null;
          const active = chosen === section.id;
          return (
            <div
              key={section.id}
              className="relative min-w-0"
              style={{
                gridColumn: `${place.x + 1} / span ${place.w}`,
                gridRow: `${place.y + 1} / span ${place.h}`,
              }}
            >
              <button
                type="button"
                data-arrange-section={section.id}
                aria-describedby={`${id}-how`}
                data-arrange-place={placeWords(section.name, place)}
                className={`bg-lv-surface text-lv-text rounded-app-lg flex size-full cursor-grab touch-none flex-col items-start justify-start gap-0.5 overflow-hidden border p-2 text-start select-none focus-visible:outline-2 focus-visible:outline-offset-2 active:cursor-grabbing ${
                  active ? 'border-lv-brand' : 'border-lv-line'
                }`}
                onFocus={() => setChosen(section.id)}
                onKeyDown={(event) => onKey(event, section.id)}
                onPointerDown={(event) => start(event, section.id, 'move')}
                onPointerMove={move}
                onPointerUp={end}
                onPointerCancel={end}
              >
                {/* What it holds, so one tile is told from the next (#531),
                    then its kind and, for screen readers, where it is,
                    which the size stands for. */}
                <span className="flex w-full min-w-0 items-center gap-2">
                  {section.picture ? (
                    // Decoration: the words beside it say what this is.
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={section.picture}
                      alt=""
                      data-arrange-picture
                      draggable={false}
                      className="rounded-app-lg size-7 flex-none object-cover"
                    />
                  ) : null}
                  <span className="flex min-w-0 flex-col">
                    {section.holds ? (
                      <span
                        data-arrange-holds
                        className="text-app-small max-w-full truncate font-semibold"
                      >
                        {section.holds}
                        <span className="sr-only">, </span>
                      </span>
                    ) : null}
                    <span
                      className={`text-app-small max-w-full truncate ${
                        section.holds ? 'text-lv-text-2' : 'font-semibold'
                      }`}
                    >
                      {section.name}
                      <span className="sr-only">
                        {placeWords(section.name, place).slice(
                          section.name.length
                        )}
                      </span>
                    </span>
                  </span>
                </span>
                <span aria-hidden className="text-lv-text-2 text-app-small">
                  {place.w} × {place.h}
                </span>
              </button>
              <span
                aria-hidden
                data-arrange-corner
                className="bg-lv-primary absolute right-0.5 bottom-0.5 size-4 cursor-nwse-resize touch-none rounded-sm"
                onPointerDown={(event) => start(event, section.id, 'size')}
                onPointerMove={move}
                onPointerUp={end}
                onPointerCancel={end}
              />
            </div>
          );
        })}
      </div>
      <p role="status" className="sr-only" data-arrange-said>
        {said}
      </p>
    </div>
  );
}
