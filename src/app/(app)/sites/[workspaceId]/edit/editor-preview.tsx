'use client';

import {
  BlockFrame,
  EditMode,
  limitsFor,
  PreviewMode,
  type BlockArrangeDrag,
  type BlockDropPlace,
  type BlockNudge,
  type EditChange,
  type EditPick,
  type EditTarget,
  type GridRows,
  type PageLayouts,
} from '@levuche/ui';
import {
  memo,
  type RefObject,
  useDeferredValue,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useAppLanguage, useSay } from '@/components/app-words';
import { CreatorPage } from '@/components/creator-page';
import { pageBlocks } from '@/components/page-blocks';
import {
  nudge,
  placeSection,
  placeWords,
  samePlaces,
  tileSizes,
  type ArrangeScreen,
  type Place,
} from '@/lib/arrange';
import {
  blockPanel,
  missingInWords,
  missingParts,
  sellsHere,
} from '@/lib/blocks';
import type { Block } from '@/lib/db';
import type { PageFrame } from '@/lib/page-layout';
import type { pageTheme } from '@/lib/page-fonts';
import { showsInView, stateViews } from '@/lib/page-states';
import { blocksToDraw, type ShowAtOnce } from '@/lib/preview-blocks';
import type { usePageLanguageWords } from '@/hooks/use-page-language-words';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';
import { lengthWords } from '@/lib/selling/calls';
import type { LiveItem } from '@/lib/selling/gates';
import { priceWords } from '@/lib/selling/price-terms';
import {
  pickedItem,
  pickedMinutes,
  pickedPrice,
  PRODUCT_CURRENCY_SHOWN,
  PRODUCT_LENGTH_SHOWN,
  PRODUCT_MEMBERSHIP_SHOWN,
  PRODUCT_PRICE_SHOWN,
  PRODUCT_SERVICE_SHOWN,
} from '@/lib/selling/products';
import { placesOn } from './arrange-board';
import { SideBySide, type SideScreen } from './side-by-side';

/**
 * A section takes the same box in its editor frame as on the page itself. It
 * fills its place beside a taller one: SiteGrid's `*:grow` does that on the
 * page, but here it reaches only the frame. The room the frame keeps under a
 * section for the add button comes out of the gap to the next one, so it adds
 * nothing, and where sections touch (color blocks) there is none.
 */
const AS_ON_THE_PAGE =
  '*:grow [--frame-room:min(calc(var(--block-frame-button)/2-0.25rem),var(--site-section-gap,1rem))] pb-(--frame-room)! mb-[calc(-1*var(--frame-room))]';

/** The frame's own words, in creators' words ("section", not "block"). */
const FRAME_LABELS = {
  add: 'Add a section below',
  settings: 'Edit',
  delete: 'Remove',
  place: 'Drag to move on the page',
  resize: 'Drag to resize',
  sizes: 'Size',
};

/** The one-press sizes' names on a section's frame (#532, #551). */
const SIZE_NAMES = {
  small: 'Small',
  wide: 'Wide',
  tall: 'Tall',
  large: 'Large',
} as const;

/**
 * What a press on the page does. The preview may be drawn from a moment
 * ago, so it only says which section: the editor's own functions, as they
 * are now, find the section and change it.
 */
export type PreviewActions = {
  select: (id: string) => void;
  move: (id: string, by: -1 | 1) => void;
  drop: (from: string, onto: string, where: BlockDropPlace) => void;
  duplicate: (id: string) => void;
  settings: (id: string) => void;
  remove: (id: string) => void;
  add: (after: string) => void;
  arrange: (on: ArrangeScreen, places: Place[]) => void;
  /** Where a section went, for screen readers. */
  said: (words: string) => void;
  edited: (change: EditChange) => void;
  picked: (pick: EditPick) => void;
  readValue: (target: EditTarget) => string | undefined;
};

/** The page itself, drawn again only when what it shows changed. */
const Page = memo(CreatorPage);

/**
 * The page as visitors will see it, beside the settings: with a frame round
 * each section to change it in place, still for a viewer, or on every
 * screen side by side (#733).
 *
 * Typing must stay quick on a long page, so the sections and the look are
 * drawn from React's deferred copy: the key shows in its box first, and the
 * page follows as soon as there's time (blocksToDraw says what can't wait).
 * Only this component is drawn again for that, never the settings.
 */
export const EditorPreview = memo(function EditorPreview({
  blocks,
  atOnce,
  theme: themeNow,
  words,
  frame,
  layouts,
  gridScreen,
  rows,
  stylePreviews,
  productsPicked,
  items,
  stateView,
  selected,
  readOnly,
  screens,
  width,
  zoom,
  actions,
}: {
  blocks: readonly Block[];
  /** The section whose words were just typed on the page itself. */
  atOnce: ShowAtOnce | null;
  theme: ReturnType<typeof pageTheme>;
  words: ReturnType<typeof usePageLanguageWords>;
  frame: PageFrame;
  layouts: PageLayouts;
  /** The screen the page's grid is drawn for. */
  gridScreen: ArrangeScreen;
  rows: GridRows;
  /** Custom style typed and not applied yet, by section id (#729). */
  stylePreviews: Readonly<Record<string, string>>;
  /** The products picked here (#188), by item id, for their prices. */
  productsPicked: Readonly<Record<string, LiveItem>>;
  /** The page's products as the selling checks last read them. */
  items: Readonly<Record<string, LiveItem | null>> | undefined;
  /** The page state the preview shows the page in (C14). */
  stateView: string;
  selected: string | null;
  readOnly: boolean;
  /** Set to draw the page on each of these screens at once. */
  screens?: readonly SideScreen[];
  /** A tablet's or computer's true width, and the zoom that makes it fit. */
  width?: number;
  zoom?: number;
  actions: RefObject<PreviewActions | null>;
}) {
  const say = useSay();
  const language = useAppLanguage();
  const spoken = language !== null && language !== 'en';
  const frameLabels = useMemo(
    () =>
      Object.fromEntries(
        Object.entries(FRAME_LABELS).map(([key, label]) => [key, say(label)])
      ) as typeof FRAME_LABELS,
    [say]
  );
  const later = useDeferredValue(blocks);
  const theme = useDeferredValue(themeNow);
  const shown = blocksToDraw(blocks, later, atOnce);

  const drawn = useMemo(
    () =>
      // A selling section draws its picked product's price (#188): the one
      // just picked here, or the item as the selling checks last read it.
      pageBlocks(
        shown.map((one) => {
          // A section's own custom style, typed and not applied yet (#729).
          const tried = stylePreviews[one.id];
          const block =
            tried === undefined
              ? one
              : { ...one, props: { ...one.props, customCss: tried } };
          const itemId = sellsHere(block) ? pickedItem(block.props) : null;
          if (!itemId) return block;
          const item = productsPicked[itemId] ?? items?.[itemId];
          const minutes = pickedMinutes(block.props, item);
          const price = pickedPrice(block.props, item);
          return price
            ? {
                ...block,
                props: {
                  ...block.props,
                  [PRODUCT_PRICE_SHOWN]: priceWords(
                    price,
                    CREATOR_SELLING_WORDS.price
                  ),
                  // A Tip jar's amounts are minor units of this (#361).
                  [PRODUCT_CURRENCY_SHOWN]: price.currency.toUpperCase(),
                  // A call's length beside it (#369).
                  ...(minutes
                    ? { [PRODUCT_LENGTH_SHOWN]: lengthWords(minutes) }
                    : {}),
                  // A service's packages, deposit and delivery time (#348).
                  ...(item?.service
                    ? { [PRODUCT_SERVICE_SHOWN]: item.service }
                    : {}),
                  // A membership's tiers and prices (#346).
                  ...(item?.membership
                    ? { [PRODUCT_MEMBERSHIP_SHOWN]: item.membership }
                    : {}),
                },
              }
            : block;
        }),
        ({ id }) => {
          const block = shown.find((b) => b.id === id);
          // Names the part still empty, "who said it to quote 1" (#294).
          const missing = missingParts(block?.type ?? '', block?.props);
          return (
            <button
              type="button"
              onClick={() => actions.current?.select(id)}
              className="border-site-border text-site-text-2 rounded-tile w-full cursor-pointer border-2 border-dashed bg-transparent p-4 text-start font-[inherit]"
            >
              <span className="text-site-text block font-semibold">
                {say(blockPanel(block?.type ?? '')?.label ?? '')}
              </span>
              {spoken
                ? say('Fill this section in to show it.')
                : `Add ${missingInWords(missing)} to show this section.`}
            </button>
          );
        }
      ),
    [shown, stylePreviews, productsPicked, items, actions, say, spoken]
  );

  // Each block in the frame that gives it its buttons on the page. The
  // blocks themselves have none: the frame only reports what was pressed,
  // and the editor changes the page and saves it.
  // On a page with the profile beside the rest, the same frame also places
  // and resizes its section on the grid, where it is and with its own
  // content (#551): no separate screen. It changes the arrangement of the
  // screen the preview is showing; each screen keeps its own.
  const arrangeHere = !readOnly && frame === 'beside';
  const placesNow = useMemo(
    () =>
      arrangeHere
        ? placesOn(
            drawn.map(({ id, kind, side, size }) => ({
              id,
              kind,
              side,
              size,
              name: '',
            })),
            layouts,
            gridScreen,
            rows
          )
        : [],
    [arrangeHere, drawn, layouts, gridScreen, rows]
  );
  /**
   * Arranging on the page itself (#551): the arrangement a drag began from,
   * and the one being dragged (drawn, not yet saved).
   */
  const dragFrom = useRef<Place[] | null>(null);
  const [dragging, setDragging] = useState<Place[] | null>(null);

  const framed = useMemo(() => {
    const viewing =
      stateViews(shown).find((one) => one.value === stateView) ?? null;
    const placed = (id: string, name: string, next: Place[]) => {
      if (samePlaces(next, placesNow)) return;
      actions.current?.arrange(gridScreen, next);
      const place = next.find((item) => item.i === id);
      if (place) actions.current?.said(placeWords(name, place));
    };
    return drawn.flatMap((section) => {
      const i = shown.findIndex((b) => b.id === section.id);
      const block = shown[i];
      if (!block || !showsInView(block.props, viewing)) return [];
      const { id } = block;
      const name = say(blockPanel(block.type)?.label ?? block.type);
      const limits = limitsFor(section.kind, gridScreen, section.size, rows);
      const here = placesNow.find((place) => place.i === id);
      const arrange =
        arrangeHere && here
          ? {
              sizes: tileSizes(gridScreen, limits).map((one) => ({
                id: one.size,
                label: say(SIZE_NAMES[one.size]),
                pressed: here.w === one.w && here.h === one.h,
              })),
              onSize: (size: string) => {
                const one = tileSizes(gridScreen, limits).find(
                  (item) => item.size === size
                );
                if (one)
                  placed(
                    id,
                    name,
                    placeSection(placesNow, id, { w: one.w, h: one.h }, limits)
                  );
              },
              onNudge: (how: BlockNudge) =>
                placed(id, name, nudge(placesNow, id, how, limits)),
              onArrange: (drag: BlockArrangeDrag) => {
                if (drag.phase === 'start') {
                  dragFrom.current = placesNow;
                  return;
                }
                const from = dragFrom.current;
                const item = from?.find((place) => place.i === id);
                if (!from || !item) return;
                const next = placeSection(
                  from,
                  id,
                  drag.how === 'move'
                    ? {
                        x: item.x + Math.round(drag.cols),
                        y: item.y + drag.rows,
                      }
                    : {
                        w: item.w + Math.round(drag.cols),
                        h: item.h + Math.round(drag.rows),
                      },
                  limits
                );
                if (drag.phase === 'move') {
                  setDragging(samePlaces(next, from) ? null : next);
                  return;
                }
                dragFrom.current = null;
                setDragging(null);
                if (samePlaces(next, from)) return;
                actions.current?.arrange(gridScreen, next);
                const place = next.find((one) => one.i === id);
                if (place) actions.current?.said(placeWords(name, place));
              },
            }
          : {};
      return [
        {
          ...section,
          children: (
            <BlockFrame
              id={id}
              label={name}
              selected={id === selected}
              first={i === 0}
              last={i === shown.length - 1}
              className={AS_ON_THE_PAGE}
              onSelect={(at) => actions.current?.select(at)}
              labels={frameLabels}
              {...(readOnly
                ? {}
                : {
                    onMove: (by: -1 | 1) => actions.current?.move(id, by),
                    onDrop: (from: string, where: BlockDropPlace) =>
                      actions.current?.drop(from, id, where),
                    onDuplicate: () => actions.current?.duplicate(id),
                    onSettings: () => actions.current?.settings(id),
                    onDelete: () => actions.current?.remove(id),
                    onAdd: () => actions.current?.add(id),
                    ...arrange,
                  })}
            >
              {section.children}
            </BlockFrame>
          ),
        },
      ];
    });
  }, [
    drawn,
    shown,
    stateView,
    placesNow,
    arrangeHere,
    gridScreen,
    rows,
    selected,
    readOnly,
    actions,
    say,
    frameLabels,
  ]);
  const layoutsNow = useMemo(
    () => (dragging ? { ...layouts, [gridScreen]: dragging } : layouts),
    [dragging, layouts, gridScreen]
  );

  const page = (
    <Page
      blocks={framed}
      frame={frame}
      theme={theme}
      words={words}
      layouts={screens ? layouts : layoutsNow}
      preview
    />
  );
  if (screens)
    return (
      <SideBySide
        screens={screens}
        page={() => <PreviewMode>{page}</PreviewMode>}
      />
    );
  return (
    // A tablet or computer page at the screen's true width, zoomed down to
    // fit, so it lays out as that screen does.
    <div data-preview-page style={{ width, zoom }}>
      {readOnly ? (
        <PreviewMode>{page}</PreviewMode>
      ) : (
        // Words are typed on the page itself; a link, picture or other
        // setting picked there opens its field in the panel.
        <EditMode
          onEdit={(change) => actions.current?.edited(change)}
          onPick={(pick) => actions.current?.picked(pick)}
          readValue={(target) => actions.current?.readValue(target)}
        >
          {page}
        </EditMode>
      )}
    </div>
  );
});
