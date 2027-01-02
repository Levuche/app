'use client';

import { Sentence, useSay } from '@/components/app-words';
import { sayProblem } from '@/lib/app-words/problems';
import {
  GRID_BREAKPOINTS,
  OUTSIDE_SERVICES,
  schemeTheme,
  SOCIAL_PLATFORM_INFO,
  type BlockDropPlace,
  type EditChange,
  type EditPick,
  type PageLayouts,
} from '@levuche/ui';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  type ReactNode,
  type SyntheticEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useMemo,
  useState,
  useSyncExternalStore,
} from 'react';
import {
  ArrowDownIcon,
  ArrowUpIcon,
  ChevronDownIcon,
  ComputerIcon,
  CopyIcon,
  HelpIcon,
  LinkIcon,
  PhoneIcon,
  ScreensIcon,
  PlusIcon,
  PublishIcon,
  TabletIcon,
  TrashIcon,
} from '@/components/app-icons';
import { ScreenHeader, TopBarActions } from '@/components/app-ui/screen-header';
import { PreviewButton } from '@/components/preview-button';
import { usePageLanguageWords } from '@/hooks/use-page-language-words';
import { useTrackEvent } from '@/hooks/use-track-event';
import { IconButton } from '@/components/icon-button';
import { pageBlocks } from '@/components/page-blocks';
import { sectionName } from '@/lib/section-menu';
import {
  type PageProduct,
  pickedItem,
  pickedPrice,
  productItem,
} from '@/lib/selling/products';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';
import type { LiveItem } from '@/lib/selling/gates';
import type { SectionRead } from '@/lib/section-read';
import { ClipUploads, PictureUploads } from '@/components/settings-fields';
import { MoneyFields, type MoneySettings } from '@/components/settings/money';
import { control } from '@/components/settings/parts';
import { SwatchThemeProvider } from '@/components/settings/swatch-theme';
import { AccessibilityList } from '@/components/accessibility-list';
import { AskedSetting, type Asked } from '@/components/settings/asked';
import { Sheet } from '@/components/sheet';
import {
  blockPanel,
  blockProblems,
  isPlayerBlock,
  isSellingBlock,
  panelSettings,
  READ_BLOCKS,
  readyProps,
  sellsHere,
  takesProduct,
} from '@/lib/blocks';
import {
  sectionFieldProblem,
  shortProfileService,
  shortShareService,
} from '@/lib/section-links';
import type { ShareLinkRead } from '@/lib/share-link-read';
import { sizeBucket } from '@/lib/editor-events';
import { buttonClasses } from '@/lib/button';
import type { Block } from '@/lib/db';
import { TIP_JAR } from '@/lib/selling/tips';
import { ARRANGE_SCREENS, type ArrangeScreen, type Place } from '@/lib/arrange';
import {
  designColors,
  designRows,
  ownFontNames,
  withCustomCss,
  type DesignVersion,
  type PageDesign,
} from '@/lib/design';
import {
  StylePreview,
  withPreview,
  type ShowStyle,
} from '@/components/settings/style-preview';
import { pathsUp, readAt, setAt } from '@/lib/edit-paths';
import { firstSteps } from '@/lib/first-steps';
import type { LinkCardRead } from '@/lib/link-card';
import { fillLinkCard, fillPlayer, refreshLinkCard } from '@/lib/link-details';
import type { PageFrame } from '@/lib/page-layout';
import { linkChoices, linkFromPaste, type LinkChoice } from '@/lib/paste-link';
import {
  designProblems,
  sectionHighlightProblem,
  MISSING_BACKGROUND,
  MISSING_PICTURE,
  ownFiles,
} from '@/lib/publish';
import {
  accessibilityNotes,
  type AccessibilityNote,
} from '@/lib/accessibility';
import { panelOfPath, type Panel } from '@/lib/setting-panels';
import { galleryUrl } from '@/lib/site';
import { sectionHelpHref } from '@/lib/section-help';
import {
  addBlock,
  type EditResult,
  moveBlock,
  pickProduct,
  removeBlock,
  saveBlock,
  saveLayout,
} from './actions';
import { keepDesignFold, useDesignFolds } from './design-fold';
import type { SaleMoved } from './sale-card';
import { CallPanel, SellingPanel } from './selling-panel';
import { useDesignSave, useFrameSave } from './use-page-saves';
import { useCheckedSaves } from '@/lib/use-checked-saves';
import { publishSite } from '../publish/actions';
import { PressOnce } from '@/components/press-once';
import { TeammatesNote } from '@/components/teammates-note';
import {
  PayoutsPaused,
  publishLabel,
  SellingCantCheck,
  sellingBlocks,
  SellingBanner,
  SellingLines,
  SellingSummary,
} from '@/components/selling-publish';
import {
  salesSeen,
  sellingGates,
  type SellingContext,
} from '@/lib/selling/gates';
import { stateNote, stateViews } from '@/lib/page-states';
import type { ShowAtOnce } from '@/lib/preview-blocks';
import { saleNote } from '@/lib/selling/sale-note';
import { PolicyPins, type PinChoice } from '../policies/policy-pins';
import { isTextField, LinkMenu, PastedNotice, pastedText } from './link-menu';
import { SectionPicker } from './section-picker';
import { membersNote, type TierChoice, WhoSees } from './who-sees';
import { sectionHint } from '@/lib/arrange-hint';
import { type AddedSection, ArrangeBoard, placeAdded } from './arrange-board';
import { EditorPreview, type PreviewActions } from './editor-preview';
import { SectionSettings } from './section-settings';
import { sectionSettingNote } from '@/lib/setting-notes';
import { styleWarnings } from '@/lib/style-checks';
import { useSideBySideFits } from './side-by-side';
import { useShowInPreview } from './use-show-in-preview';
import {
  copyPreset,
  copyTargets,
  deletePreset,
  pickPreset,
  renamePreset,
  savePreset,
  updatePreset,
} from './preset-actions';
import { StylePresetBar } from './style-preset-bar';
import {
  overrides,
  resetToPreset,
  type StylePreset,
  takesPresets,
} from '@/lib/style-presets';
import { DesignPanel } from './design-panel';
import { fontUploader } from './font-uploader';
import { clipUploader } from './clip-uploader';
import { PageFonts } from '@/components/settings/font';
import { OwnPages } from '@/components/settings/own-pages';
import type { OwnSite } from '@/lib/own-links';
import { pageCatalogueFonts, pageTheme } from '@/lib/page-fonts';
import { pictureUploader } from './picture-uploader';
import { ReadAgain, readWords, type Rereading } from './read-again';
import { FirstLook } from './first-look';
import { SetupStrip } from './setup-strip';
import { AskAgent, type AskAgentPage } from './ask-agent';
import { useAfterAi } from './editor-with-ai';
import {
  HOVER_PREVIEW_MS,
  hoverPreviewOf,
  type HoverPreview,
} from '@/lib/hover-preview';
import { readOnlyWords } from '@/components/role-notice';
import {
  attentionMovedWords,
  attentionPicked,
  attentionTakenFrom,
  withoutAttention,
} from '@/lib/attention';
import { WaitingNote } from '@/components/waiting-requests';
import type { WaitingItem } from '@/lib/agent/waiting';

/** How long typing has to stop before a block is saved. */
const SAVE_AFTER_MS = 700;

/** The buttons that send a form, as ui's PreviewMode reads them. */
const SEND_BUTTONS =
  'button:not([type]), button[type="submit" i], input[type="submit" i], input[type="image" i]';

/** The preview's width on each screen; the grid lays itself out to fit. */
const SCREENS = {
  phone: { label: 'Phone', width: 390, icon: PhoneIcon },
  tablet: { label: 'Tablet', width: 820, icon: TabletIcon },
  desktop: { label: 'Computer', width: 1200, icon: ComputerIcon },
} as const;
type Screen = keyof typeof SCREENS;

/** Every screen, for the preview's side by side (#733). */
const EVERY_SCREEN = (Object.keys(SCREENS) as Screen[]).map((key) => ({
  key,
  label: SCREENS[key].label,
  width: SCREENS[key].width,
}));

/**
 * The screen the page's grid is drawn for at `width` px: the grid picks by
 * its own width (ui's GRID_BREAKPOINTS, in rem), not by the preview's
 * screen button, so a "Computer" preview squeezed under 1024 px shows, and
 * must arrange, the tablet's places.
 */
function gridScreenAt(width: number): ArrangeScreen {
  if (width >= GRID_BREAKPOINTS.desktop * 16) return 'desktop';
  if (width >= GRID_BREAKPOINTS.tablet * 16) return 'tablet';
  return 'phone';
}

type SaveState =
  { kind: 'saved' } | { kind: 'saving' } | { kind: 'error'; message: string };

/**
 * What the last pasted link or removal did, for the note that can take it
 * back.
 */
type Pasted =
  | {
      kind: 'added';
      id: string;
      label: string;
      /** The first setting it still needs, by name and label. */
      needs?: { name: string; label: string };
      /** A link card reading its page (#5): while it does, and how it went. */
      reading?: 'busy' | 'filled' | 'failed';
      /**
       * Read from its own site, not a page's title: whose, and the button
       * that reads it again (a GitHub profile, #12, a live section, #253).
       */
      from?: { site: string; button: string };
    }
  | { kind: 'removed'; label: string }
  /** A short Share link being opened for its full link (#249), or not. */
  | { kind: 'opening' | 'unopened'; service: string }
  /** A section taken off the page, with what it said, to put back. */
  | { kind: 'deleted'; block: Block; at: number; label: string };

/** What the Publish sheet needs from the server, as the page was loaded. */
export type Publishing = {
  /** Whether a version has gone live before: then it's "Update your page". */
  published: boolean;
  /** Whether the draft differed from the live version on load. */
  changes: boolean;
  paid: boolean;
  /**
   * Whether it's a showcase (#565): the team never publishes or buys one,
   * and its share link shows the draft as saved.
   */
  showcase?: boolean;
  status: 'unpublished' | 'live' | 'offline' | 'paused' | 'deleted';
  /** The page's policies (#10), to choose which go out. */
  policies: PinChoice[];
  /**
   * Whether an AI agent changed the draft since the live version: then the
   * creator publishes from the publish screen, which lists those changes.
   */
  byAgents: boolean;
  /**
   * Whether the site has more pages than this one (#22): then it's
   * published from the publish screen, which checks and lists them all.
   */
  severalPages?: boolean;
  /**
   * Who else changed the draft in the last few minutes, as a note, or null
   * (#437). Publishing isn't blocked by it.
   */
  teammates: string | null;
  /**
   * What the selling checks compare the page with (#192), read on the
   * server when the page sells or has pack sections; null otherwise, or
   * when it couldn't be read (the sheet then can't check, and says so).
   */
  selling: SellingContext | null;
};

/** The menu of blocks a pasted link can become, while it's open. */
type OpenLinkMenu = {
  /** A new one for each paste, so the menu opens fresh. */
  id: number;
  link: string;
  choices: LinkChoice[];
  /** Where the keyboard was, to give it back when the menu closes. */
  from: HTMLElement | null;
};

/** How long "Removed" stays, once Undo has done its work. */
const REMOVED_NOTE_MS = 5000;
/** How long a removed section can be put back from its note. */
const UNDO_REMOVE_MS = 10000;

/**
 * The page editor (#20): the page's sections in reading order, each
 * opening in place with its settings, and the page as visitors will see it.
 * One "Add a section" opens a sheet of sections and the paste-a-link box;
 * Publish opens a sheet that says what's left before it goes out. On a
 * phone, a bar at the bottom switches between editing and the preview and
 * holds Publish. Every change saves itself as the draft; nothing goes live
 * until it's published.
 */
export function PageEditor({
  workspaceId,
  pageId,
  pageQuery,
  frame: initialFrame,
  initialDesign,
  initialBlocks,
  initialLayouts = {},
  initialSelected,
  initialSetting,
  initialTab = 'sections',
  initialView = 'edit',
  firstLook = false,
  logo,
  designHelp,
  own,
  missingFiles,
  readOnly,
  canPublish = !readOnly,
  ownerName = null,
  heading,
  help,
  notice,
  agent,
  setup,
  publishing,
  selling = false,
  canSell = false,
  memberTiers = [],
  withoutSections,
  addedByAgents = [],
  agentAsks = [],
  initialPresets = [],
}: {
  workspaceId: string;
  pageId: string;
  /** The page's id for the address (`?page=`); none on Home. */
  pageQuery?: string;
  frame: PageFrame;
  /** The page's saved design (#3): its look, colours and font. */
  initialDesign: PageDesign;
  /** The page's style presets (#730), with the sections that follow each. */
  initialPresets?: readonly StylePreset[];
  initialBlocks: Block[];
  /** Where the sections sit on each screen, where the creator arranged them (#9). */
  initialLayouts?: PageLayouts;
  /** The block to open with, when it's on the page. */
  initialSelected?: string;
  /** The setting to open in it, as "pictures.0.alt" (#734). */
  initialSetting?: string;
  /** The left column to open with: Design for the publish checks' colours. */
  initialTab?: 'sections' | 'design';
  /** On a phone, which half to open on: the page itself for one just made. */
  initialView?: 'edit' | 'preview';
  /** A page just made (#18): the Design tab asks for its look first. */
  firstLook?: boolean;
  /** The page's logo (logo-field.tsx), last on the Design tab. */
  logo?: ReactNode;
  /** The Help link to the design guide, on the Design tab. */
  designHelp?: ReactNode;
  /** The site's own pages, for links to them (#22). */
  own?: OwnSite;
  /**
   * Uploaded pictures the page shows that are no longer kept for it
   * (keptFiles), for the Publish sheet's checks.
   */
  missingFiles?: readonly string[];
  readOnly: boolean;
  /** Whether they may publish too (SITE_PUBLISH), not only change it. */
  canPublish?: boolean;
  /** Who a viewer can ask to change the page (#436). */
  ownerName?: string | null;
  /** The screen's h1, beside the save line and Publish. */
  heading: ReactNode;
  /** The Help link, beside them. */
  help: ReactNode;
  /** A note to show under the heading, such as the privacy reminder. */
  notice?: ReactNode;
  /**
   * The page for the bar's Ask an AI agent (ask-agent.tsx): only where
   * agents are on and the person may edit; leave out to show nothing.
   */
  agent?: AskAgentPage;
  /**
   * Until the page is first published, for an editor: how many policy links
   * it has, so the setup strip can count the first steps.
   */
  setup?: { policies: number };
  publishing: Publishing;
  /**
   * The page shows selling sections in Add a section (sellingVisible,
   * #186): on unless staff turned selling off for the page.
   */
  selling?: boolean;
  /** Sections Levuche has no key for yet (section-keys.ts). */
  withoutSections?: readonly string[];
  /**
   * The sections an AI agent added since the live version: a selling one
   * reads "Not on sale yet · added by your assistant" (#193).
   */
  addedByAgents?: readonly string[];
  /**
   * Whether the person may put things on sale (`sell`: owner and admins):
   * they pick a selling section's product (#188); others read who does.
   */
  canSell?: boolean;
  /** The tiers a section can be for (#383), once one was on sale. */
  memberTiers?: readonly TierChoice[];
  /**
   * Agents' requests on this page that wait on them or that their own
   * agent asked (#786): each above the section it touches, the rest above
   * the list of sections.
   */
  agentAsks?: readonly WaitingItem[];
}) {
  const send = useTrackEvent();
  const [uploadPicture] = useState(() =>
    pictureUploader(workspaceId, (bytes) =>
      send('picture_uploaded', { size: sizeBucket(bytes) })
    )
  );
  const [uploadClip] = useState(() => clipUploader(workspaceId, uploadPicture));
  const [uploadFont] = useState(() => fontUploader(workspaceId));
  const [blocks, setBlocks] = useState(initialBlocks);
  const router = useRouter();
  /**
   * The selling reads asked for again here (#803), by the sections they
   * were for, so a read that still can't answer isn't asked for again.
   */
  const sellingRead = useRef(new Set<string>());
  // The blocks as they are now, for work that finishes later (#5).
  const blocksNow = useRef(blocks);
  useEffect(() => {
    blocksNow.current = blocks;
  });
  // Sections taken off the page, so work that finishes later (a link card
  // reading its page) doesn't change or save one that's gone.
  const removed = useRef(new Set<string>());
  // A hover or tap just picked, shown on its section (or `page` for the
  // Design tab's) for a moment, so it shows without a pointer (#767).
  const [flash, setFlash] = useState<{
    id: string;
    how: HoverPreview;
  } | null>(null);
  const flashTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined
  );
  const flashFor = (id: string, how: HoverPreview | null) => {
    if (!how) return;
    clearTimeout(flashTimer.current);
    setFlash({ id, how });
    flashTimer.current = setTimeout(() => setFlash(null), HOVER_PREVIEW_MS);
  };
  useEffect(() => () => clearTimeout(flashTimer.current), []);
  // Custom style typed and not applied yet, shown in the preview while its
  // box is open (#729): `site` for the Design tab, a block's id for its
  // section.
  const [stylePreviews, setStylePreviews] = useState<
    Readonly<Record<string, string>>
  >({});
  const previewStyle = useCallback(
    (key: string): ShowStyle =>
      (css) =>
        setStylePreviews((was) => withPreview(was, key, css)),
    []
  );
  const [selected, setSelected] = useState<string | null>(
    initialBlocks.find((b) => b.id === initialSelected)?.id ??
      initialBlocks[0]?.id ??
      null
  );
  const [screen, setScreen] = useState<Screen>('phone');
  // Every screen at once, beside each other (#733), on an editor wide
  // enough for it; the single screen stays the usual view.
  const [sideBySide, setSideBySide] = useState(false);
  const sideBySideFits = useSideBySideFits();
  /** The left column: the page's sections, or its design (#3). */
  const [tab, setTab] = useState(initialTab);
  // Until they go on to the sections: then it's an ordinary Design tab.
  const [looking, setLooking] = useState(firstLook);
  const [design, setDesign] = useState(initialDesign);
  // The free fonts the page uses, for the section font picker's limit
  // (app#1138).
  const pageFonts = useMemo(
    () => ({
      used: pageCatalogueFonts(design, blocks),
      // For rich text (app#1151): the page's own fonts and its cards' colour.
      own: ownFontNames(design),
      fill: designColors(design).surface ?? designColors(design).bg,
    }),
    [design, blocks]
  );
  // A link in a section can go to one of the site's own pages (#22).
  const ownPagesFor = (type: string) => (own ? { site: own, type } : null);
  const storeDesign = useDesignSave(workspaceId, initialDesign);
  /**
   * For a page that follows the visitor's device: which version of its
   * colours the Design tab changes and the preview shows.
   */
  const [version, setVersion] = useState<DesignVersion>('light');
  const [frame, setFrame] = useState(initialFrame);
  const storeFrame = useFrameSave(workspaceId, pageId, initialFrame);
  /** The creator's own arrangement on each screen (#9), and whether it's being changed. */
  const [layouts, setLayouts] = useState<PageLayouts>(initialLayouts);
  // Each screen's arrangement saves naming the one it replaces (#437).
  const storeLayout = useCheckedSaves<Place[] | null>(
    initialLayouts as Record<string, Place[] | null>,
    (on, places, seen) =>
      saveLayout(workspaceId, pageId, on, places, seen ?? null)
  );
  const [arranging, setArranging] = useState(false);
  /**
   * Arranging on the page itself (#551): the screen the preview's grid is
   * drawn for and what was last done, for screen readers (the drag itself
   * is in editor-preview.tsx).
   */
  const previewBox = useRef<HTMLDivElement>(null);
  // The hover or tap just picked for a section shows on its frame in the
  // preview, on every screen it's drawn on (#767).
  useEffect(() => {
    const box = previewBox.current;
    if (!box || !flash || flash.id === 'page') return;
    const frames = [
      ...box.querySelectorAll<HTMLElement>(
        `[data-edit-block="${CSS.escape(flash.id)}"]`
      ),
    ];
    for (const frame of frames)
      frame.setAttribute('data-hover-preview', flash.how);
    return () => {
      for (const frame of frames) frame.removeAttribute('data-hover-preview');
    };
  }, [flash]);
  const [gridScreen, setGridScreen] = useState<ArrangeScreen>('desktop');
  const [placeSaid, setPlaceSaid] = useState('');
  /**
   * A send pressed on a form in the preview (#732): forms send only from
   * the live page, so the preview (ui's PreviewMode) sends nothing and the
   * editor says so under the preview's heading.
   */
  const [sendPressed, setSendPressed] = useState(false);
  const pressedSend = (event: SyntheticEvent) => {
    const target = event.target;
    if (!(target instanceof Element) || !target.closest('form')) return;
    if (event.type === 'submit') return setSendPressed(true);
    // Pressing the button's own words opens them for typing instead.
    if (target.closest('[data-edit]')) return;
    if (target.closest(SEND_BUTTONS)) setSendPressed(true);
  };
  /**
   * How far the single preview is zoomed down: a tablet or computer page is
   * drawn at the screen's true width (1200 px for a computer) so its own
   * layout for that screen shows, then zoomed to fit the editor's room. A
   * phone's is drawn at the room it has, as on a phone, with no zoom.
   */
  const trueWidth = screen === 'phone' ? undefined : SCREENS[screen].width;
  const [fit, setFit] = useState(1);
  useEffect(() => {
    const box = previewBox.current;
    if (!box || !trueWidth) return setFit(1);
    const read = () => setFit(Math.min(1, box.clientWidth / trueWidth) || 1);
    read();
    const watch = new ResizeObserver(read);
    watch.observe(box);
    return () => watch.disconnect();
  }, [trueWidth]);
  useEffect(() => {
    const box = previewBox.current;
    if (!box) return;
    const read = () => {
      const grid = box.querySelector('[data-site-grid]');
      // The laid-out width: the preview zooms the page down to fit, and a
      // zoomed grid's on-screen width isn't the one its layout picks by.
      if (grid instanceof HTMLElement)
        setGridScreen(gridScreenAt(grid.offsetWidth));
    };
    read();
    const watch = new ResizeObserver(read);
    watch.observe(box);
    return () => watch.disconnect();
    // Another screen redraws the grid at its width, maybe in a box as wide.
  }, [screen]);
  /** Sections added below another one, still to be put under it on each arranged screen. */
  const added = useRef(new Map<string, AddedSection>());
  const [save, setSave] = useState<SaveState>({ kind: 'saved' });
  /** On a phone, which half shows: the sections or the preview. */
  const afterAi = useAfterAi();
  const [view, setView] = useState(afterAi ? 'preview' : initialView);
  /**
   * Which page state the preview shows the page in (C14): every section, as
   * the editor always has, or the page as a visitor with some states on
   * sees it. Kept only while the editor is open.
   */
  const [stateView, setStateView] = useState('all');
  // From 1024 px the sections and the preview show side by side, so the
  // phone's Preview tab and its view don't apply.
  const wide = useWideEditor();
  /** Whether anything was saved since the page loaded. */
  const [changedHere, setChangedHere] = useState(false);
  const addSheet = useRef<HTMLDialogElement>(null);
  const publishSheet = useRef<HTMLDialogElement>(null);
  /**
   * The block whose "Add a section below" opened the Add sidebar: what's
   * picked goes right after it. Null when Add was opened from the list, so
   * it goes at the end.
   */
  const [addingAfter, setAddingAfter] = useState<string | null>(null);
  /** Counts the sidebar's openings, so each one starts with a fresh search. */
  const [addOpened, setAddOpened] = useState(0);
  /** A pasted link's choices (#12), and what the last one added. */
  const [linkMenu, setLinkMenu] = useState<OpenLinkMenu | null>(null);
  const [pasted, setPasted] = useState<Pasted | null>(null);
  /** Where the last moved block went, for screen readers (#9). */
  const [moved, setMoved] = useState('');
  const [linkField, setLinkField] = useState('');
  const [linkFieldError, setLinkFieldError] = useState(false);
  const menus = useRef(0);
  const linkFieldRef = useRef<HTMLInputElement>(null);
  /**
   * A setting picked on the page, to bring the settings panel to once it's
   * drawn (path '' for the panel itself). The folded lists and groups around
   * it open for it (AskedSetting). Null once that's done.
   */
  const askedFirst =
    initialSetting && initialTab === 'sections'
      ? initialBlocks.find((b) => b.id === initialSelected)
      : undefined;
  const [asked, setAsked] = useState<Asked | null>(
    askedFirst && initialSetting
      ? { section: askedFirst.id, path: initialSetting }
      : null
  );
  /** The settings tab open in each section, while the editor is open. */
  const [panels, setPanels] = useState<Record<string, Panel>>(() => {
    const panel =
      askedFirst && initialSetting
        ? panelOfPath(askedFirst.type, initialSetting)
        : undefined;
    return askedFirst && panel ? { [askedFirst.id]: panel } : {};
  });
  /** The page's own custom style, asked for by the list of #734. */
  const [styleAsked, setStyleAsked] = useState(
    initialTab === 'design' && initialSetting === 'customCss'
  );
  const designFolds = useDesignFolds();
  const settingsRef = useRef<HTMLElement>(null);
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const pending = useRef(0);

  /** Runs a save, keeping the status line true while any is in flight. */
  const run = useCallback(async <T,>(work: Promise<EditResult<T>>) => {
    pending.current += 1;
    setSave({ kind: 'saving' });
    try {
      const result = await work;
      if ('error' in result) {
        setSave({ kind: 'error', message: result.error });
        return null;
      }
      // Saved only once nothing else is in flight or waiting to go out.
      if (pending.current === 1 && timers.current.size === 0)
        setSave({ kind: 'saved' });
      setChangedHere(true);
      return result.ok;
    } catch {
      setSave({
        kind: 'error',
        message: 'Your last change didn’t save. Check your connection.',
      });
      return null;
    } finally {
      pending.current -= 1;
    }
  }, []);

  /**
   * Each section's saved time as this editor last saw it. A save sends it,
   * so a change made elsewhere meanwhile (an AI agent, another tab) stops
   * the save with a word instead of being overwritten.
   */
  const savedAt = useRef(
    new Map(initialBlocks.map((b) => [b.id, b.updatedAt]))
  );
  /** Each section's saves go one after another, each with the last's time. */
  const saving = useRef(new Map<string, Promise<unknown>>());
  const saveProps = useCallback(
    (id: string, type: string, props: Record<string, unknown>) => {
      const next = (saving.current.get(id) ?? Promise.resolve()).then(
        async () => {
          const at = await run(
            saveBlock(
              workspaceId,
              id,
              type,
              props,
              savedAt.current.get(id) ?? ''
            )
          );
          if (at) savedAt.current.set(id, at);
          return at;
        }
      );
      saving.current.set(id, next);
      return next;
    },
    [run, workspaceId]
  );
  /** The products picked here (#188), by item id, for their prices. */
  const [productsPicked, setProductsPicked] = useState<
    Record<string, LiveItem>
  >({});

  /**
   * Picks a selling section's product, or takes it off (#188), in line
   * with the section's other saves so each names the saved time the last
   * one gave back. Its `sell` (and the words it filled) come from the server.
   */
  const pick = (block: Block, product: PageProduct | null) => {
    if (removed.current.has(block.id)) return;
    const next = (saving.current.get(block.id) ?? Promise.resolve()).then(
      async () => {
        const done = await run(
          pickProduct(
            workspaceId,
            block.id,
            product?.id ?? null,
            savedAt.current.get(block.id) ?? ''
          )
        );
        if (!done) return null;
        savedAt.current.set(block.id, done.updatedAt);
        if (product)
          setProductsPicked((was) => ({
            ...was,
            [product.id]: productItem(product, workspaceId),
          }));
        setBlocks((all) =>
          all.map((b) => {
            if (b.id !== block.id) return b;
            const props = { ...b.props };
            delete props.sell;
            if (done.sell) props.sell = done.sell;
            // Words typed here since the press stay.
            if (done.title && !String(props.title ?? '').trim())
              props.title = done.title;
            if (done.detail && !String(props.detail ?? '').trim())
              props.detail = done.detail;
            return { ...b, props };
          })
        );
        return done.updatedAt;
      }
    );
    saving.current.set(block.id, next);
  };

  /**
   * After a Put on sale press (#803): the page's selling checks are read
   * again. A press that moved the section to its product's price now
   * (#1444) saved the section too, so it takes the new `sell` and saved
   * time, as a pick does, and its next save isn't refused.
   */
  const putOnSale = (block: Block, moved?: SaleMoved) => {
    if (moved && !removed.current.has(block.id)) {
      // After any save of the section still on its way, so that one's
      // older time doesn't take this one's place.
      const next = (saving.current.get(block.id) ?? Promise.resolve()).then(
        () => savedAt.current.set(block.id, moved.updatedAt)
      );
      saving.current.set(block.id, next);
      setBlocks((all) =>
        all.map((b) =>
          b.id === block.id
            ? { ...b, props: { ...b.props, sell: moved.sell } }
            : b
        )
      );
    }
    router.refresh();
  };

  /** A section the server just made, with its first saved time. */
  const seen = (block: Block) => savedAt.current.set(block.id, block.updatedAt);

  const [presets, setPresets] =
    useState<readonly StylePreset[]>(initialPresets);
  /** The preset a section follows (#730), or null. */
  const presetOf = (blockId: string) =>
    presets.find((preset) => preset.sections.includes(blockId)) ?? null;
  /** The presets with `blockId` following `presetId` only (or none). */
  const relink = (blockId: string, presetId: string | null) =>
    setPresets((all) =>
      all.map((preset) => {
        const without = preset.sections.filter((id) => id !== blockId);
        return {
          ...preset,
          sections: preset.id === presetId ? [...without, blockId] : without,
        };
      })
    );
  /**
   * Sends a section's waiting change now and waits for its saves, so a
   * preset action reads what the creator sees.
   */
  const settle = async (block: Block) => {
    const waiting = timers.current.get(block.id);
    if (waiting) {
      clearTimeout(waiting);
      timers.current.delete(block.id);
      const now = blocksNow.current.find((b) => b.id === block.id);
      if (now) void saveProps(block.id, block.type, now.props);
    }
    await saving.current.get(block.id);
    return blocksNow.current.find((b) => b.id === block.id) ?? block;
  };
  const presetActions = (block: Block) => {
    const following = presetOf(block.id);
    return {
      onPick: async (presetId: string | null) => {
        await settle(block);
        const done = await run(
          pickPreset(
            workspaceId,
            block.id,
            presetId,
            savedAt.current.get(block.id) ?? ''
          )
        );
        if (done === null && presetId !== null) return false;
        if (done) {
          savedAt.current.set(block.id, done.updatedAt);
          setBlocks((all) =>
            all.map((b) =>
              b.id === block.id ? { ...b, props: done.props } : b
            )
          );
        }
        relink(block.id, presetId);
        return true;
      },
      onSave: async (name: string) => {
        const now = await settle(block);
        const made = await savePreset(workspaceId, block.id, now.props, name);
        if ('error' in made) return made.error;
        setPresets((all) => [
          ...all.map((preset) => ({
            ...preset,
            sections: preset.sections.filter((id) => id !== block.id),
          })),
          made.ok,
        ]);
        return null;
      },
      onUpdate: async () => {
        if (!following) return false;
        const now = await settle(block);
        const done = await run(
          updatePreset(workspaceId, following.id, block.id, now.props)
        );
        if (!done) return false;
        for (const one of done.saved)
          savedAt.current.set(one.id, one.updatedAt);
        const saved = new Map(done.saved.map((one) => [one.id, one.props]));
        setBlocks((all) =>
          all.map((b) =>
            saved.has(b.id) ? { ...b, props: saved.get(b.id)! } : b
          )
        );
        setPresets((all) =>
          all.map((preset) =>
            preset.id === following.id
              ? { ...preset, props: done.preset.props }
              : preset
          )
        );
        return true;
      },
      onReset: (name: string) => {
        if (following)
          change(block, resetToPreset(block.props, following.props, name));
      },
      onRename: async (name: string) => {
        if (!following) return null;
        const done = await renamePreset(workspaceId, following.id, name);
        if ('error' in done) return done.error;
        setPresets((all) =>
          all.map((preset) =>
            preset.id === following.id ? { ...preset, name } : preset
          )
        );
        return null;
      },
      onDelete: async () => {
        if (!following) return false;
        const done = await run(deletePreset(workspaceId, following.id));
        if (!done) return false;
        setPresets((all) => all.filter((preset) => preset.id !== following.id));
        return true;
      },
      loadTargets: async () => {
        const found = await copyTargets(workspaceId);
        return 'error' in found ? found.error : found.ok;
      },
      onCopy: async (to: string) => {
        if (!following) return '';
        const done = await copyPreset(workspaceId, following.id, to);
        return 'error' in done ? done.error : `Copied as “${done.ok}”.`;
      },
    };
  };

  // Warn before leaving with a change still waiting to save.
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (timers.current.size > 0 || pending.current > 0)
        event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);

  /**
   * The section that just took Catch the eye from others (#785), and the
   * words that say so under its setting.
   */
  const [attentionMoved, setAttentionMoved] = useState<{
    id: string;
    text: string;
  } | null>(null);

  const change = (block: Block, props: Record<string, unknown>) => {
    if (removed.current.has(block.id)) return;
    flashFor(block.id, hoverPreviewOf(block.props, props));
    setBlocks((all) =>
      all.map((b) => (b.id === block.id ? { ...b, props } : b))
    );
    setSave({ kind: 'saving' });
    const waiting = timers.current.get(block.id);
    if (waiting) clearTimeout(waiting);
    timers.current.set(
      block.id,
      setTimeout(() => {
        timers.current.delete(block.id);
        void saveProps(block.id, block.type, props);
      }, SAVE_AFTER_MS)
    );
    // Catch the eye plays on one section of a page (ui#319): picking it
    // here takes it off any other, and says so under the setting.
    if (attentionPicked(block.props, props)) {
      const taken = attentionTakenFrom(
        blocks.map((b) => (b.id === block.id ? { ...b, props } : b)),
        block.id
      );
      for (const other of taken) change(other, withoutAttention(other.props));
      setAttentionMoved(
        taken.length
          ? { id: block.id, text: attentionMovedWords(taken.length) }
          : null
      );
    }
  };

  /**
   * A new arrangement for one screen (#9), or null for the grid's own:
   * it shows at once and saves once the moving stops.
   */
  const changeLayout = (on: ArrangeScreen, given: Place[] | null) => {
    // Undo can bring back a place for a section removed since.
    const places =
      given &&
      given.filter((place) =>
        blocksNow.current.some((block) => block.id === place.i)
      );
    setLayouts((was) => {
      const next = { ...was };
      if (places) next[on] = places;
      else delete next[on];
      return next;
    });
    setSave({ kind: 'saving' });
    const key = `layout:${on}`;
    const waiting = timers.current.get(key);
    if (waiting) clearTimeout(waiting);
    timers.current.set(
      key,
      setTimeout(() => {
        timers.current.delete(key);
        void run(storeLayout<EditResult>(on, places));
      }, SAVE_AFTER_MS)
    );
  };

  /** A new design shows at once and saves once the picking stops. */
  const changeDesign = (next: PageDesign) => {
    flashFor('page', hoverPreviewOf(design, next));
    setDesign(next);
    setSave({ kind: 'saving' });
    const waiting = timers.current.get('design');
    if (waiting) clearTimeout(waiting);
    timers.current.set(
      'design',
      setTimeout(() => {
        timers.current.delete('design');
        void run(storeDesign(next));
      }, SAVE_AFTER_MS)
    );
  };

  const changeFrame = (next: PageFrame) => {
    setFrame(next);
    void run(storeFrame(next));
  };

  const theme = useMemo(
    () =>
      schemeTheme(
        pageTheme(
          stylePreviews.site === undefined
            ? design
            : withCustomCss(design, stylePreviews.site),
          blocks
        ),
        version
      ),
    [design, stylePreviews.site, blocks, version]
  );
  // The sections' built-in words, in the page's language (#1335).
  const pageWords = usePageLanguageWords(design.language);
  const gridRows = designRows(design);

  /**
   * Adds a block of `type`, with `props` when it's a copy or comes from a
   * pasted link, at the end of the page or right after the block `after`.
   * Gives back the new block, or null when it wasn't added.
   */
  const addAt = async (
    type: string,
    after?: string,
    props?: Record<string, unknown>,
    copy = false
  ): Promise<Block | null> => {
    const at = after ? blocks.findIndex((b) => b.id === after) + 1 : -1;
    // One save: added, filled in and in its place, or not at all (#1184).
    const made = await run(
      addBlock(workspaceId, pageId, type, props, at > 0 ? at : undefined)
    );
    if (!made) return null;
    send('block_added', { type });
    seen(made);
    if (after) added.current.set(made.id, { after, copy });
    setBlocks((all) => {
      if (at <= 0) return [...all, made];
      const next = [...all];
      next.splice(at, 0, made);
      return next;
    });
    setSelected(made.id);
    return made;
  };

  /** Opens the Add sidebar, to add at the end or after the block `after`. */
  const openAdd = (after: string | null = null) => {
    setAddingAfter(after);
    if (after) setSelected(after);
    setAddOpened((n) => n + 1);
    addSheet.current?.showModal();
  };

  /**
   * Adds a section picked in the Add sidebar at the end, or after the
   * section whose "Add a section below" opened it, and opens it.
   */
  const add = async (type: string) => {
    addSheet.current?.close();
    const after = blocks.some((b) => b.id === addingAfter)
      ? (addingAfter ?? undefined)
      : undefined;
    setAddingAfter(null);
    const made = await addAt(type, after);
    if (made) {
      // It opens in the list, which the Design tab would hide.
      chooseTab('sections');
      setAsked({ section: made.id, path: '' });
    }
  };

  /**
   * Takes a block off the page at once, and puts it back where it was if
   * the server refuses; true once it's gone. Saves go out one at a time,
   * so the removal may wait behind a slower one (a link card reading its
   * page): the page shouldn't show the section meanwhile.
   */
  const remove = async (id: string) => {
    const waiting = timers.current.get(id);
    if (waiting) clearTimeout(waiting);
    timers.current.delete(id);
    const at = blocks.findIndex((b) => b.id === id);
    const block = blocks[at];
    removed.current.add(id);
    setBlocks((all) => all.filter((b) => b.id !== id));
    setSelected((current) => (current === id ? null : current));
    if (await run(removeBlock(workspaceId, id))) {
      if (block) send('block_removed', { type: block.type });
      return true;
    }
    removed.current.delete(id);
    if (block)
      setBlocks((all) =>
        all.some((b) => b.id === id)
          ? all
          : [...all.slice(0, at), block, ...all.slice(at)]
      );
    return false;
  };

  /**
   * Adds the block a pasted link becomes (#12), right after the selected
   * block (at the end when none is), filled in with the link. On a screen
   * the creator arranged it goes right under that block, and on the others
   * the grid places it as it places any block (page-layout.ts).
   */
  const addFromLink = async (choice: LinkChoice) => {
    setLinkMenu(null);
    const after = blocks.some((b) => b.id === selected)
      ? (selected ?? undefined)
      : undefined;
    const block = await addAt(choice.type, after, choice.props);
    if (!block) return;
    const missing = new Set(readyProps(choice.type, choice.props).missing);
    const needs = blockPanel(choice.type)?.settings.find((field) =>
      missing.has(field.label)
    );
    // A link card reads its page (#5), a player its title and cover (#255).
    const reads =
      choice.type === 'link-card'
        ? 'card'
        : isPlayerBlock(choice.type)
          ? 'player'
          : READ_BLOCKS.includes(choice.type)
            ? 'source'
            : null;
    const from = readWords(choice.type, choice.props);
    setPasted({
      kind: 'added',
      id: block.id,
      label: blockPanel(choice.type)?.label ?? choice.label,
      needs: needs && { name: needs.name, label: needs.label },
      ...(reads ? { reading: 'busy' as const } : {}),
      ...(from ? { from: { site: from.site, button: from.words.button } } : {}),
    });
    if (reads === 'card') await fillFromPage(block, choice.props);
    if (reads === 'player') await fillPlayerFromLink(block, choice.props);
    if (reads === 'source') await readSource(block, true);
  };

  /**
   * Reads what a section shows from its own site, a GitHub profile (#12) or
   * a live section (#253): the server reads it and keeps it on the section,
   * as one of its saves, so it goes after the section's waiting change (a
   * link just typed) and names the saved time that change gave back. A
   * pasted link says how it went in the pasted note, the section's button
   * under itself.
   */
  const readSource = async (block: Block, pasted = false) => {
    if (!pasted) setRereading({ id: block.id, state: 'busy' });
    await settle(block);
    const next = (saving.current.get(block.id) ?? Promise.resolve()).then(
      async () => {
        let read: SectionRead | null = null;
        try {
          const answer = await fetch(`/api/sites/${workspaceId}/read-section`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              blockId: block.id,
              savedAt: savedAt.current.get(block.id) ?? '',
            }),
          });
          read = answer.ok ? ((await answer.json()) as SectionRead) : null;
        } catch {
          read = null;
        }
        const ok = read && 'ok' in read ? read.ok : null;
        if (ok) {
          savedAt.current.set(block.id, ok.savedAt);
          setBlocks((all) =>
            all.map((b) =>
              b.id === block.id
                ? {
                    ...b,
                    props: {
                      ...b.props,
                      data: ok.data,
                      updatedAt: ok.updatedAt,
                    },
                  }
                : b
            )
          );
        }
        if (pasted)
          setPasted((note) =>
            note?.kind === 'added' && note.id === block.id
              ? { ...note, reading: ok ? 'filled' : 'failed' }
              : note
          );
        else
          setRereading({
            id: block.id,
            state: ok ? 'updated' : 'failed',
            message: read && 'error' in read ? read.error : undefined,
          });
        return ok?.savedAt ?? null;
      }
    );
    saving.current.set(block.id, next);
    await next;
  };

  /**
   * Reads the page a link card points to (#5). A plain fetch, not a server
   * action: those run one at a time, so a slow page here would hold up
   * every save made meanwhile. Null when the request itself failed.
   */
  const readPage = async (
    href: string,
    kind?: 'player'
  ): Promise<LinkCardRead | null> => {
    try {
      const answer = await fetch(`/api/sites/${workspaceId}/link-card`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(kind ? { link: href, kind } : { link: href }),
      });
      return answer.ok ? ((await answer.json()) as LinkCardRead) : null;
    } catch {
      return null;
    }
  };

  /**
   * "Read the page again" on a link card (#5): what its page says now
   * replaces the card's title, line, picture and icon, so a card stays up
   * to date when the page changes or the link does.
   */
  const [rereading, setRereading] = useState<
    (Rereading & { id: string }) | null
  >(null);
  const readAgain = async (block: Block) => {
    setRereading({ id: block.id, state: 'busy' });
    const read = await readPage(String(block.props.href ?? ''));
    const current = blocksNow.current.find((b) => b.id === block.id);
    if (!read || !('ok' in read) || !current) {
      setRereading({
        id: block.id,
        state: 'failed',
        message: read && 'error' in read ? read.error : undefined,
      });
      return;
    }
    const next = refreshLinkCard(current.props, read.ok);
    if (next) change(current, next);
    setRereading({ id: block.id, state: next ? 'updated' : 'same' });
  };

  /**
   * Fills a link card in from the page it links to (#5): its title, line,
   * picture and icon, only where the creator hasn't typed anything since.
   */
  const fillFromPage = async (
    block: Block,
    started: Record<string, unknown>
  ) => {
    const read = await readPage(String(started.href ?? ''));
    const ok = read && 'ok' in read ? read.ok : null;
    const current = blocksNow.current.find((b) => b.id === block.id);
    const next =
      ok && current
        ? fillLinkCard(current.props, ok, String(started.title ?? ''))
        : null;
    if (current && next) change(current, next);
    setPasted((note) =>
      note?.kind === 'added' && note.id === block.id
        ? { ...note, reading: next ? 'filled' : 'failed' }
        : note
    );
  };

  /**
   * Fills a pasted player's title and cover (#255), read from its service
   * on the server and the cover kept in the site's pictures, only where
   * the creator hasn't set them since. A live page shows that cover and a
   * link out, so without one it drew an empty box. The note then asks only
   * for what is still missing.
   */
  const fillPlayerFromLink = async (
    block: Block,
    started: Record<string, unknown>
  ) => {
    const link = String(started.url ?? started.video ?? '');
    const read = await readPage(link, 'player');
    const ok = read && 'ok' in read ? read.ok : null;
    const current = blocksNow.current.find((b) => b.id === block.id);
    const next = ok && current ? fillPlayer(current.props, ok) : null;
    if (current && next) change(current, next);
    const missing = new Set(
      readyProps(block.type, next ?? current?.props ?? started).missing
    );
    const needs = blockPanel(block.type)?.settings.find((field) =>
      missing.has(field.label)
    );
    setPasted((note) =>
      note?.kind === 'added' && note.id === block.id
        ? {
            ...note,
            needs: needs && { name: needs.name, label: needs.label },
            reading: next ? 'filled' : 'failed',
          }
        : note
    );
  };

  /**
   * A short Share link pasted (#249): the server opens it for the full
   * link, which then adds its player as any pasted link. One that can't be
   * opened adds nothing and says how to get the full link, since a link
   * card for spotify.link isn't what was meant. A profile's short link
   * (pin.it, facebook.com/share, #12) is opened for the profile, which
   * then offers its Social card.
   */
  const openShortLink = async (
    link: string,
    name: string,
    from: HTMLElement | null
  ) => {
    setPasted({ kind: 'opening', service: name });
    let full: string | null = null;
    try {
      const answer = await fetch(`/api/sites/${workspaceId}/share-link`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ link }),
      });
      const read = answer.ok ? ((await answer.json()) as ShareLinkRead) : null;
      full = read && 'ok' in read ? read.ok : null;
    } catch {
      full = null;
    }
    if (full && latest.current.pasteLink(full, from)) return;
    setPasted({ kind: 'unopened', service: name });
  };

  /**
   * Text pasted into the editor: a link adds its block, or opens the menu
   * when more than one block fits. False when the text isn't a link, so
   * the paste goes on as usual.
   */
  const pasteLink = (text: string, from: HTMLElement | null) => {
    const link = linkFromPaste(text) ?? '';
    const short = shortShareService(link);
    const profile = short ? null : shortProfileService(link);
    const name = short
      ? (OUTSIDE_SERVICES[short]?.name ?? short)
      : profile
        ? SOCIAL_PLATFORM_INFO[profile].name
        : null;
    if (name) {
      void openShortLink(link || text.trim(), name, from);
      return true;
    }
    const choices = linkChoices(text);
    if (choices.length === 0) return false;
    if (choices.length === 1) {
      void addFromLink(choices[0]);
    } else {
      setPasted(null);
      menus.current += 1;
      setLinkMenu({
        id: menus.current,
        link: linkFromPaste(text) ?? text.trim(),
        choices,
        from,
      });
    }
    return true;
  };

  /**
   * Removes a section at once, with Undo in the note instead of asking
   * first: what it said is kept until the note goes.
   */
  const removeSection = async (id: string) => {
    const at = blocks.findIndex((b) => b.id === id);
    if (at < 0) return;
    const block = blocks[at];
    if (await remove(id)) {
      // It no longer follows a preset (the server ended the link).
      relink(id, null);
      setPasted({
        kind: 'deleted',
        block,
        at,
        label: blockPanel(block.type)?.label ?? sectionName(block.type),
      });
    }
  };

  /** Puts a removed section back where it was, with what it said. */
  const restore = async (gone: { block: Block; at: number }) => {
    setPasted(null);
    const at = Math.min(gone.at, blocks.length);
    // One save: back with what it said and where it was, or not at all (#1184).
    const made = await run(
      addBlock(
        workspaceId,
        pageId,
        gone.block.type,
        gone.block.props,
        at < blocks.length ? at : undefined
      )
    );
    if (!made) return;
    seen(made);
    setBlocks((all) => {
      const next = [...all];
      next.splice(Math.min(at, next.length), 0, made);
      return next;
    });
    setSelected(made.id);
  };

  // A pasted block removed some other way has nothing left to undo.
  const pastedNote =
    pasted?.kind === 'added' && !blocks.some((b) => b.id === pasted.id)
      ? null
      : pasted;

  /** Takes back what the note is about: a pasted block, or a removal. */
  const undoPaste = async () => {
    if (pastedNote?.kind === 'deleted') return restore(pastedNote);
    if (pastedNote?.kind !== 'added') return;
    const { id, label } = pastedNote;
    if (await remove(id)) setPasted({ kind: 'removed', label });
  };

  // The latest handlers, for the listeners below, which are set up once.
  const latest = useRef({ pasteLink, undoPaste, pasted, linkMenu });
  useEffect(() => {
    latest.current = { pasteLink, undoPaste, pasted: pastedNote, linkMenu };
  });

  /** Closes the menu and gives the keyboard back to where it was. */
  const closeLinkMenu = useCallback(() => {
    const from = latest.current.linkMenu?.from;
    setLinkMenu(null);
    if (from?.isConnected) from.focus({ preventScroll: true });
  }, []);

  // A link pasted anywhere in the editor, outside a text field, adds its
  // block; Ctrl+Z (Cmd+Z on a Mac) right after takes it back, as it takes
  // back a removed section.
  useEffect(() => {
    if (readOnly) return;
    const onPaste = (event: ClipboardEvent) => {
      if (event.defaultPrevented || isTextField(event.target)) return;
      const from =
        document.activeElement instanceof HTMLElement &&
        document.activeElement !== document.body
          ? document.activeElement
          : null;
      if (latest.current.pasteLink(pastedText(event.clipboardData), from))
        event.preventDefault();
    };
    const onKey = (event: KeyboardEvent) => {
      const { pasted: last, linkMenu: open } = latest.current;
      if (
        (last?.kind === 'added' || last?.kind === 'deleted') &&
        !open &&
        (event.ctrlKey || event.metaKey) &&
        !event.shiftKey &&
        event.key.toLowerCase() === 'z' &&
        !isTextField(event.target)
      ) {
        event.preventDefault();
        void latest.current.undoPaste();
      }
    };
    document.addEventListener('paste', onPaste);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('paste', onPaste);
      document.removeEventListener('keydown', onKey);
    };
  }, [readOnly]);

  // "Removed" goes by itself, after a while longer when it can still be
  // undone; "Added" stays while Undo can still be used.
  useEffect(() => {
    if (pasted?.kind !== 'removed' && pasted?.kind !== 'deleted') return;
    const timer = setTimeout(
      () => setPasted(null),
      pasted.kind === 'deleted' ? UNDO_REMOVE_MS : REMOVED_NOTE_MS
    );
    return () => clearTimeout(timer);
  }, [pasted]);

  /** The "Paste a link" field: a link pasted or typed there adds its block. */
  const submitLinkField = () => {
    if (pasteLink(linkField, null)) {
      addSheet.current?.close();
      setLinkField('');
      setLinkFieldError(false);
    } else {
      setLinkFieldError(true);
    }
  };

  /** Puts block `id` at `to` in the page's reading order, and saves it. */
  const place = (id: string, to: number) => {
    const from = blocks.findIndex((b) => b.id === id);
    if (from < 0 || to < 0 || to >= blocks.length || to === from) return;
    const next = blocks.filter((b) => b.id !== id);
    next.splice(to, 0, blocks[from]);
    setBlocks(next);
    const name = blockPanel(blocks[from].type)?.label ?? blocks[from].type;
    setMoved(`${name} moved to ${to + 1} of ${blocks.length}.`);
    void run(moveBlock(workspaceId, id, to));
  };

  const move = (id: string, by: -1 | 1) =>
    place(id, blocks.findIndex((b) => b.id === id) + by);

  /** Block `from`, dragged onto `onto`, goes before or after it. */
  const drop = (from: string, onto: string, where: BlockDropPlace) => {
    const others = blocks.filter((b) => b.id !== from);
    const at = others.findIndex((b) => b.id === onto);
    if (at < 0) return;
    place(from, where === 'after' ? at + 1 : at);
  };

  /** A copy of `block`, with what it says now, right after it. */
  const duplicate = (block: Block) => {
    const waiting = timers.current.get(block.id);
    if (waiting) {
      // Save the original first, so the two don't differ.
      clearTimeout(waiting);
      timers.current.delete(block.id);
      void saveProps(block.id, block.type, block.props);
    }
    void addAt(block.type, block.id, block.props, true);
  };

  /** The section whose words were just typed on the page itself. */
  const [atOnce, setAtOnce] = useState<ShowAtOnce | null>(null);
  /** Words typed on the page itself, saved like any other change. */
  const edited = ({ block: id, path, value }: EditChange) => {
    const block = blocks.find((b) => b.id === id);
    if (!block) return;
    const props = setAt(block.props, path, value);
    setAtOnce({ id: block.id, props });
    change(block, props);
  };

  /**
   * Shows the Sections or the Design tab, and keeps it in the address
   * (`?tab=design`), so a reload or a fresh read of the page stays on it.
   */
  const chooseTab = (next: 'sections' | 'design') => {
    setTab(next);
    const url = new URL(window.location.href);
    if (next === 'design') url.searchParams.set('tab', 'design');
    else {
      url.searchParams.delete('tab');
      url.searchParams.delete('start');
      setLooking(false);
    }
    if (url.href !== window.location.href)
      window.history.replaceState(null, '', url);
  };

  /**
   * Opens section `id` in the list and brings its field at `path` ('' for
   * the section itself) into view: on the Sections tab, also when Design
   * was showing, and on a phone in the list rather than the preview.
   */
  const openSection = (id: string | null, path = '') => {
    setView('edit');
    chooseTab('sections');
    setSelected(id);
    // Switch to the tab that holds the field (#175), so it can be focused.
    const type = blocks.find((b) => b.id === id)?.type;
    const panel = id && type && path ? panelOfPath(type, path) : undefined;
    if (id && panel) setPanels((was) => ({ ...was, [id]: panel }));
    setAsked({ section: id ?? '', path });
  };

  useShowInPreview(selected);

  /** Opens the setting that fixes what the accessibility list says (#734). */
  const openNote = ({ blockId, setting }: AccessibilityNote) => {
    publishSheet.current?.close();
    if (blockId) return openSection(blockId, setting);
    setView('edit');
    chooseTab('design');
    setStyleAsked(true);
  };

  // The page's custom style sits in a folded group of the Design tab: open
  // it, then give its box the keyboard.
  useEffect(() => {
    if (!styleAsked) return;
    if (!designFolds['custom-style']) {
      keepDesignFold(designFolds, 'custom-style', true);
      return;
    }
    const box = document.querySelector<HTMLElement>(
      '[data-design-custom-style] textarea'
    );
    box?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    box?.focus({ preventScroll: true });
    queueMicrotask(() => setStyleAsked(false));
  }, [styleAsked, designFolds]);

  // Opened from the Publish screen's list: once is enough, so a reload
  // doesn't move the keyboard again.
  useEffect(() => {
    const url = new URL(window.location.href);
    if (!url.searchParams.has('setting')) return;
    url.searchParams.delete('setting');
    window.history.replaceState(null, '', url);
  }, []);

  /** A link, picture or other part picked on the page: open its field. */
  const picked = ({ block: id, path }: EditPick) => openSection(id, path);

  const showSettings = (id: string) => openSection(id);

  // Once the picked section is open, bring its field into view and give it
  // the keyboard: the nearest field the setting has, or the section's own
  // button. A folded list item or group (#180, #181) draws its fields only
  // once it's open, so the ones around the field opened with the section
  // (AskedSetting).
  useEffect(() => {
    if (!asked) return;
    // Answered: a list drawn again later opens nothing by itself.
    queueMicrotask(() => setAsked((now) => (now === asked ? null : now)));
    const { path } = asked;
    const panel = settingsRef.current;
    if (!panel) return;
    let field = path
      ? pathsUp(path)
          .map((path) =>
            panel.querySelector<HTMLElement>(
              `[data-setting="${CSS.escape(path)}"]`
            )
          )
          .find(Boolean)
      : null;
    // A setting hidden until another is set (#177) opens that one instead.
    const showsWith = field?.dataset.showsWith;
    if (field && showsWith)
      field = panel.querySelector<HTMLElement>(
        `[data-setting="${CSS.escape(showsWith)}"]`
      );
    // A folded list item (#180) around it opens first.
    for (
      let fold = field?.closest('details:not([open])');
      fold;
      fold = fold.parentElement?.closest('details:not([open])')
    )
      (fold as HTMLDetailsElement).open = true;
    // The first control shown (a picture's address box may be folded
    // away, #179), but not a row's Help button, which sits before it.
    const control = [
      ...(field?.querySelectorAll<HTMLElement>(
        'input, textarea, select, button:not([data-help])'
      ) ?? []),
    ].find((one) => !one.closest('[hidden]'));
    // A folded list item or group (#180, #181) around it opens first.
    for (
      let fold = (control ?? field)?.closest('details:not([open])');
      fold;
      fold = fold.parentElement?.closest('details:not([open])')
    )
      (fold as HTMLDetailsElement).open = true;
    const target =
      control ?? panel.querySelector<HTMLElement>('button[aria-expanded]');
    target?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    target?.focus({ preventScroll: true });
  }, [asked]);

  /**
   * A Tip jar's Amounts are typed as fans read them, in the picked
   * product's currency, and saved in its smallest unit (#1280).
   */
  const moneyFor = (block: Block): MoneySettings | null => {
    if (block.type !== TIP_JAR) return null;
    const itemId = pickedItem(block.props);
    const price = itemId
      ? pickedPrice(
          block.props,
          productsPicked[itemId] ?? publishing.selling?.items[itemId]
        )
      : null;
    const currency = price ? price.currency.toUpperCase() : null;
    return {
      paths: ['amounts'],
      currency,
      help: CREATOR_SELLING_WORDS.section.tip.amountsHelp(currency),
      problem: CREATOR_SELLING_WORDS.section.tip.amountProblem,
    };
  };

  /** What a press on the preview does, as things are now. */
  const previewActions = useRef<PreviewActions>(null);
  /** The same for Add a section's list, which typing never draws again. */
  const addNow = useRef(add);
  const addPicked = useCallback(
    (type: string) => void addNow.current(type),
    []
  );
  useLayoutEffect(() => {
    addNow.current = add;
    previewActions.current = {
      select: (id) => setSelected(id),
      move,
      drop,
      duplicate: (id) => {
        const block = blocks.find((b) => b.id === id);
        if (block) duplicate(block);
      },
      settings: showSettings,
      remove: (id) => void removeSection(id),
      add: openAdd,
      arrange: changeLayout,
      said: (words) => setPlaceSaid(words),
      edited,
      picked,
      readValue: ({ block: id, path }) => {
        const value = readAt(
          blocks.find((b) => b.id === id)?.props ?? {},
          path
        );
        return typeof value === 'string' ? value : undefined;
      },
    };
  });

  /** The page's sections as its grid places them, without drawing them. */
  const onGrid = () =>
    pageBlocks(blocks, () => null).map(({ id, kind, side, size }) => ({
      id,
      kind,
      side,
      size,
      name: '',
    }));

  // A section added below another goes right under it on each screen the
  // creator arranged, and that arrangement is saved (#9, #12). Screens left
  // to the grid place it themselves.
  useEffect(() => {
    if (added.current.size === 0) return;
    const sections = onGrid().map(({ id, kind, side, name }) => ({
      id,
      kind,
      side,
      name,
    }));
    for (const on of ARRANGE_SCREENS) {
      const next = placeAdded(sections, layouts, on, added.current, gridRows);
      if (next) changeLayout(on, next);
    }
    for (const id of added.current.keys())
      if (
        sections.some((section) => section.id === id) ||
        !blocks.some((block) => block.id === id)
      )
        added.current.delete(id);
  });

  const arrangeHere = !readOnly && frame === 'beside';
  const arrangingHere = arranging && arrangeHere;
  const showsSideBySide = sideBySide && sideBySideFits && !arrangingHere;
  // The page state the preview shows (C14). Arranging places every section,
  // so it shows them all whatever is picked.
  const views = stateViews(blocks);
  const viewing = views.find((one) => one.value === stateView) ?? null;

  // What the Publish sheet lists before it lets the page go out, read from
  // the sections as they are now, as the publish screen's checks do.
  const fixes = blocks.flatMap((block) => {
    const problems = [...blockProblems(block.type, block.props)];
    if (ownFiles(block.props).some((id) => missingFiles?.includes(id)))
      problems.push(MISSING_PICTURE);
    const unread = sectionHighlightProblem(design, block.props);
    if (unread) problems.push(unread);
    return problems.length
      ? [
          {
            id: block.id,
            label: blockPanel(block.type)?.label ?? block.type,
            problems,
          },
        ]
      : [];
  });
  const designFixes = [
    ...(ownFiles(design.background).some((id) => missingFiles?.includes(id))
      ? [MISSING_BACKGROUND]
      : []),
    ...designProblems(design),
  ];
  // What may be hard to read or use (#734): never holds back a publish.
  const notes = readOnly ? [] : accessibilityNotes(blocks, design);
  const { published, paid, status } = publishing;
  // The selling checks on the sections as they are now: `free` for a page
  // of free sections, which shows nothing of them.
  const settled = save.kind === 'saved';
  const sellingCheck = sellingGates(
    { pages: [{ blocks }] },
    publishing.selling
  );
  const sellingHeld = sellingBlocks(sellingCheck);
  // The selling checks compare the sections with what Buildbase and the
  // records said when the editor loaded (#803). A selling section added or
  // picked since sells an item they never read, so they can't answer, and
  // the Publish sheet said "Can't check selling right now" until a reload.
  // Once the pick is saved, the page is read again: FreshEditor keeps the
  // editor as it is and hands it the new reads. Once for each set of
  // sections, so a read that really fails says so and isn't asked again.
  const sellingAgain =
    sellingCheck.state === 'cant-check' && settled && !readOnly
      ? blocks
          .filter((block) => sellsHere(block))
          .map((block) => `${block.id}:${pickedItem(block.props) ?? ''}`)
          .join(',')
      : null;
  useEffect(() => {
    if (sellingAgain === null || sellingRead.current.has(sellingAgain)) return;
    sellingRead.current.add(sellingAgain);
    router.refresh();
  }, [sellingAgain, router]);
  const changes = publishing.changes || changedHere || !published;
  const say = useSay();
  const publishWord = published ? 'Update your page' : 'Publish';
  const sectionAction = buttonClasses('quiet', 'px-3');
  // On a wide screen an open section's settings sit in a panel at the
  // right (see globals.css), and the preview makes room for it.
  const docked =
    tab !== 'design' &&
    blocks.some((block) => block.id === selected && blockPanel(block.type));
  // On a phone, Publish sits in the top bar beside the page switcher
  // (#910); a viewer's note or a failed save keeps the row at the bottom,
  // where there's room to read it.
  const barOnTop = !readOnly && canPublish && save.kind !== 'error';
  // Sections or Design, as one segmented control (app#845).
  const segment =
    'text-app-label text-lv-text-2 rounded-app-sm aria-pressed:bg-lv-surface aria-pressed:text-lv-text aria-pressed:shadow-app-xs focus-visible:outline-lv-focus inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 border-0 bg-transparent px-3 font-[inherit] font-medium transition-[background-color,color] duration-(--lv-duration-fast) focus-visible:outline-2 focus-visible:outline-offset-2 pointer-coarse:min-h-11';

  return (
    <div
      className={`font-app flex flex-col gap-6 ${barOnTop ? '' : 'max-md:pb-24'}`}
    >
      <ScreenHeader
        title={typeof heading === 'string' ? say(heading) : heading}
        actions={help}
        hideTitle
      />
      <TopBarActions
        phone={barOnTop}
        inline={(bar) => (
          <div
            data-editor-bar-row
            className="border-lv-line bg-lv-surface shadow-app-md px-gutter fixed inset-x-0 bottom-[var(--shell-tabbar-h,0px)] z-30 flex items-center gap-3 border-t pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
          >
            {bar}
          </div>
        )}
      >
        <div data-editor-bar className="contents">
          <p role="status" data-moved className="sr-only">
            {moved}
          </p>
          <p
            role="status"
            data-save={save.kind}
            className={
              save.kind === 'error'
                ? 'text-lv-danger text-app-small m-0 min-w-0 flex-1 font-medium'
                : `text-lv-text-2 text-app-small m-0 flex min-w-0 flex-1 items-center gap-1.5 ${barOnTop ? 'max-md:sr-only' : ''}`
            }
          >
            {save.kind === 'saved' && !readOnly ? (
              <span
                aria-hidden
                className="bg-lv-success inline-block size-2 shrink-0 rounded-full"
              />
            ) : null}
            {readOnly
              ? readOnlyWords(ownerName)
              : save.kind === 'saving'
                ? say('Saving…')
                : save.kind === 'error'
                  ? say(save.message)
                  : say('Saved')}
          </p>
          {agent && !readOnly ? (
            <AskAgent
              page={agent}
              canPublish={canPublish}
              onPublish={() => publishSheet.current?.showModal()}
            />
          ) : null}
          {/* The draft as visitors would see it, in a new tab: never a
              payment step. Whoever may publish may open it. */}
          {readOnly || !canPublish || publishing.showcase ? null : (
            <PreviewButton workspaceId={workspaceId} pageId={pageQuery} />
          )}
          {readOnly || !canPublish ? null : (
            <button
              type="button"
              data-open-publish
              className={buttonClasses('primary', 'px-3')}
              onClick={() => publishSheet.current?.showModal()}
            >
              {changes ? (
                // Only while there's something the live page doesn't
                // have yet (app#848), in the button as the shell's is.
                <span
                  aria-hidden
                  data-publish-dot
                  className="bg-lv-accent dark:bg-lv-on-primary size-2 shrink-0 rounded-full"
                />
              ) : (
                <PublishIcon />
              )}
              {say(publishWord)}
            </button>
          )}
        </div>
      </TopBarActions>

      {notice}

      <AccessibilityList
        notes={notes}
        workspaceId={workspaceId}
        onOpen={openNote}
      />

      {/* The one selling banner (#1037): the count opens Publish's list. */}
      {readOnly || !canPublish || publishing.showcase ? null : (
        <SellingBanner
          check={sellingCheck}
          onOpen={() => publishSheet.current?.showModal()}
        />
      )}

      {looking && !readOnly && tab === 'design' ? (
        <FirstLook
          workspaceId={workspaceId}
          onNext={() => {
            chooseTab('sections');
            setView('edit');
            window.scrollTo({ top: 0 });
          }}
        />
      ) : setup && !readOnly && !publishing.published ? (
        <SetupStrip
          workspaceId={workspaceId}
          steps={firstSteps({
            blocks,
            policies: setup.policies,
            published: false,
          })}
        />
      ) : null}

      <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:gap-8">
        <div
          className={`flex w-full flex-col gap-4 lg:max-w-md xl:max-w-lg ${
            tab === 'design' ? '' : 'min-[90rem]:max-w-[280px]'
          }`}
        >
          {/* A form, so a click that lands before the editor's script has
              loaded still switches tabs: it reloads on ?tab=, which
              page.tsx reads. Once loaded, the click switches in place. */}
          <form
            method="get"
            role="group"
            aria-label={say('What to change')}
            data-editor-tabs
            className="bg-lv-surface-2 rounded-app-md grid grid-cols-3 gap-0.5 p-0.5 lg:grid-cols-2"
          >
            {pageQuery ? (
              <input type="hidden" name="page" value={pageQuery} />
            ) : null}
            {(
              [
                ['sections', 'Sections'],
                ['design', 'Design'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="submit"
                name="tab"
                value={key}
                aria-pressed={tab === key && (wide || view === 'edit')}
                data-back-to-editing={
                  tab === key && view === 'preview' ? '' : undefined
                }
                className={segment}
                onClick={(event) => {
                  event.preventDefault();
                  chooseTab(key);
                  setView('edit');
                }}
              >
                {say(label)}
              </button>
            ))}
            {/* On a phone the preview is a third tab (app#845). */}
            <button
              type="button"
              data-preview-tab
              aria-pressed={view === 'preview'}
              className={`${segment} lg:hidden`}
              onClick={() => {
                setView('preview');
                window.scrollTo({ top: 0 });
              }}
            >
              {say('Preview')}
            </button>
          </form>
          <div
            className={`contents ${view === 'preview' ? 'max-lg:hidden' : ''}`}
          >
            {tab === 'design' ? (
              <section
                aria-labelledby="editor-design"
                className="flex flex-col gap-3"
              >
                <div className="flex items-center justify-between gap-3">
                  <h2
                    id="editor-design"
                    className="font-app-display text-app-heading text-lv-text m-0 font-semibold"
                  >
                    {say('Design')}
                  </h2>
                  {designHelp}
                </div>
                <StylePreview.Provider value={previewStyle('site')}>
                  <PageFonts.Provider value={pageFonts}>
                    <DesignPanel
                      design={design}
                      frame={frame}
                      readOnly={readOnly}
                      version={version}
                      upload={uploadPicture}
                      uploadFont={uploadFont}
                      onDesign={changeDesign}
                      onFrame={changeFrame}
                      onVersion={setVersion}
                      severalPages={publishing.severalPages}
                      arranging={arranging}
                      onArrange={() => {
                        // On a phone the preview is its own view: go to it.
                        if (!arranging) setView('preview');
                        setArranging((was) => !was);
                      }}
                    />
                  </PageFonts.Provider>
                </StylePreview.Provider>
                {logo}
              </section>
            ) : (
              <section
                aria-labelledby="editor-sections"
                className="flex flex-col gap-3"
              >
                <h2
                  id="editor-sections"
                  className="font-app-display text-app-heading text-lv-text m-0 font-semibold"
                >
                  {say('Sections')}
                </h2>
                {agentAsks
                  .filter(
                    (item) =>
                      !item.sectionId ||
                      !blocks.some((block) => block.id === item.sectionId)
                  )
                  .map((item) => (
                    <WaitingNote key={item.id} item={item} />
                  ))}
                <ol className="m-0 flex list-none flex-col gap-2 p-0">
                  {blocks.map((block, i) => {
                    const info = blockPanel(block.type);
                    const name = say(info?.label ?? sectionName(block.type));
                    const note = saleNote(
                      block,
                      addedByAgents.includes(block.id)
                    );
                    const shows = stateNote(block);
                    const open = block.id === selected;
                    const readFrom = readWords(block.type, block.props);
                    return (
                      <li
                        key={block.id}
                        ref={
                          open
                            ? (element) => void (settingsRef.current = element)
                            : undefined
                        }
                        data-editor-block={block.type}
                        data-open={open || undefined}
                        // From 1440 px the open section's settings sit in
                        // the panel at the right, so the list is flat rows,
                        // the open one tinted (#909).
                        className={`rounded-app-lg bg-lv-surface min-[90rem]:rounded-app-md border transition-[border-color,box-shadow,background-color] duration-(--lv-duration-fast) motion-reduce:transition-none min-[90rem]:border-transparent min-[90rem]:shadow-none min-[90rem]:ring-0 ${
                          open
                            ? 'border-lv-brand ring-lv-brand/20 shadow-app-sm min-[90rem]:bg-lv-brand-soft ring-2'
                            : 'border-lv-line [@media(hover:hover)]:hover:border-lv-line-strong [@media(hover:hover)]:min-[90rem]:hover:bg-lv-surface-2 min-[90rem]:bg-transparent'
                        }`}
                      >
                        {agentAsks
                          .filter((item) => item.sectionId === block.id)
                          .map((item) => (
                            <div key={item.id} className="p-1">
                              <WaitingNote item={item} />
                            </div>
                          ))}
                        <h3 className="m-0">
                          <button
                            type="button"
                            aria-expanded={open}
                            aria-controls={`section-${block.id}`}
                            className="text-lv-text text-app-body-strong focus-visible:outline-lv-focus flex min-h-12 w-full cursor-pointer items-center gap-3 rounded-[inherit] bg-transparent px-3 text-start font-[inherit] focus-visible:outline-2 focus-visible:outline-offset-2"
                            onClick={() => setSelected(open ? null : block.id)}
                          >
                            <span
                              aria-hidden
                              className={`text-app-small rounded-app-sm grid size-6 shrink-0 place-items-center font-semibold tabular-nums ${
                                open
                                  ? 'bg-lv-brand-soft text-lv-on-brand-soft'
                                  : 'bg-lv-surface-2 text-lv-text-2'
                              }`}
                            >
                              {i + 1}
                            </span>
                            <span className="flex min-w-0 flex-1 flex-col">
                              <span className="truncate">{name}</span>
                              {note ? (
                                <span
                                  data-sale-note
                                  className="text-app-small text-lv-text-2 font-normal"
                                >
                                  {note}
                                </span>
                              ) : null}
                              {membersNote(block.props, memberTiers) ? (
                                <span
                                  data-members-note
                                  className="text-app-small text-lv-text-2 font-normal"
                                >
                                  {membersNote(block.props, memberTiers)}
                                </span>
                              ) : null}
                              {shows ? (
                                <span
                                  data-state-note
                                  className="text-app-small text-lv-text-2 font-normal"
                                >
                                  {shows}
                                </span>
                              ) : null}
                            </span>
                            <ChevronDownIcon
                              aria-hidden
                              className={`shrink-0 transition-transform motion-reduce:transition-none min-[90rem]:hidden ${open ? 'rotate-180' : ''}`}
                            />
                          </button>
                        </h3>
                        {open && info ? (
                          <div
                            id={`section-${block.id}`}
                            data-editor-settings
                            className="border-lv-line flex flex-col gap-4 border-t p-4"
                          >
                            {/* The panel's title, once it sits apart from
                                the row (#909). */}
                            <p
                              aria-hidden
                              className="text-app-heading text-lv-text m-0 hidden font-semibold min-[90rem]:block"
                            >
                              {name}
                            </p>
                            {/* On a phone, as on the Edit phone board: a
                                way to close the section from its top. */}
                            <div className="flex justify-end lg:hidden">
                              <button
                                type="button"
                                data-close-section
                                className={buttonClasses('primary', 'px-3')}
                                onClick={() => {
                                  setSelected(null);
                                  // Back to the section's row, which opened it.
                                  document
                                    .querySelector<HTMLElement>(
                                      `[aria-controls="section-${block.id}"]`
                                    )
                                    ?.focus();
                                }}
                              >
                                {say('Done')}
                              </button>
                            </div>
                            {block.type === 'link-card' && !readOnly ? (
                              <ReadAgain
                                href={String(block.props.href ?? '')}
                                state={
                                  rereading?.id === block.id ? rereading : null
                                }
                                onRead={() => void readAgain(block)}
                              />
                            ) : null}
                            {readFrom && !readOnly ? (
                              <ReadAgain
                                href={readFrom.href}
                                state={
                                  rereading?.id === block.id ? rereading : null
                                }
                                onRead={() => void readSource(block)}
                                words={readFrom.words}
                              />
                            ) : null}
                            {isSellingBlock(block.type) ? (
                              <SellingPanel
                                key={block.id}
                                workspaceId={workspaceId}
                                type={block.type}
                                blockId={block.id}
                                picked={pickedItem(block.props)}
                                canSell={canSell && !readOnly}
                                onPick={(product) => pick(block, product)}
                                onPutOnSale={(moved) => putOnSale(block, moved)}
                              />
                            ) : takesProduct(block.type) &&
                              (sellsHere(block) ||
                                (selling && canSell && !readOnly)) ? (
                              <CallPanel
                                key={block.id}
                                workspaceId={workspaceId}
                                type={block.type}
                                blockId={block.id}
                                picked={pickedItem(block.props)}
                                canSell={canSell && !readOnly}
                                onPick={(product) => pick(block, product)}
                                onPutOnSale={(moved) => putOnSale(block, moved)}
                              />
                            ) : null}
                            <WhoSees
                              block={block}
                              tiers={memberTiers}
                              disabled={readOnly}
                              onChange={(props) => change(block, props)}
                            />
                            <AskedSetting.Provider
                              value={asked?.section === block.id ? asked : null}
                            >
                              <MoneyFields.Provider value={moneyFor(block)}>
                                <PictureUploads.Provider value={uploadPicture}>
                                  <ClipUploads.Provider value={uploadClip}>
                                    <PageFonts.Provider value={pageFonts}>
                                      <OwnPages.Provider
                                        value={ownPagesFor(block.type)}
                                      >
                                        <SwatchThemeProvider value={theme}>
                                          <StylePreview.Provider
                                            value={previewStyle(block.id)}
                                          >
                                            <SectionSettings
                                              id={`section-${block.id}`}
                                              settings={panelSettings(
                                                info.settings,
                                                block
                                              )}
                                              look={info.look}
                                              values={block.props}
                                              disabled={readOnly}
                                              panel={panels[block.id]}
                                              onPanel={(panel) =>
                                                setPanels((was) => ({
                                                  ...was,
                                                  [block.id]: panel,
                                                }))
                                              }
                                              onChange={(props) =>
                                                change(block, props)
                                              }
                                              fieldProblem={(path, value) =>
                                                sectionFieldProblem(
                                                  block.type,
                                                  block.props,
                                                  path,
                                                  value
                                                )
                                              }
                                              settingNote={(() => {
                                                // One look at the section's style
                                                // groups, for every line under them.
                                                const warnings = styleWarnings(
                                                  block.props,
                                                  design
                                                );
                                                return (path: string) =>
                                                  sectionSettingNote(path, {
                                                    frame,
                                                    warnings,
                                                    sectionDefaults:
                                                      design.sectionDefaults,
                                                    values: block.props,
                                                    attentionMoved:
                                                      attentionMoved?.id ===
                                                      block.id
                                                        ? attentionMoved.text
                                                        : undefined,
                                                  });
                                              })()}
                                              styleTop={
                                                takesPresets(block.type) ? (
                                                  <StylePresetBar
                                                    presets={presets.filter(
                                                      (preset) =>
                                                        preset.type ===
                                                        block.type
                                                    )}
                                                    following={presetOf(
                                                      block.id
                                                    )}
                                                    overridden={(() => {
                                                      const following =
                                                        presetOf(block.id);
                                                      if (!following) return [];
                                                      const fields = [
                                                        ...info.settings,
                                                        ...info.look,
                                                      ];
                                                      return overrides(
                                                        block.type,
                                                        block.props,
                                                        following.props
                                                      ).map((name) => ({
                                                        name,
                                                        label:
                                                          fields.find(
                                                            (f) =>
                                                              f.name === name
                                                          )?.label ?? name,
                                                      }));
                                                    })()}
                                                    readOnly={readOnly}
                                                    {...presetActions(block)}
                                                  />
                                                ) : null
                                              }
                                            />
                                          </StylePreview.Provider>
                                        </SwatchThemeProvider>
                                      </OwnPages.Provider>
                                    </PageFonts.Provider>
                                  </ClipUploads.Provider>
                                </PictureUploads.Provider>
                              </MoneyFields.Provider>
                            </AskedSetting.Provider>
                            <SectionHelp type={block.type} name={name} />
                            {readOnly ? null : (
                              <div className="border-lv-line -mx-1 flex flex-wrap gap-1 border-t pt-3">
                                <button
                                  type="button"
                                  aria-label={say('Move {name} up', { name })}
                                  disabled={i === 0}
                                  className={sectionAction}
                                  onClick={() => move(block.id, -1)}
                                >
                                  <ArrowUpIcon />
                                  {say('Up')}
                                </button>
                                <button
                                  type="button"
                                  aria-label={say('Move {name} down', { name })}
                                  disabled={i === blocks.length - 1}
                                  className={sectionAction}
                                  onClick={() => move(block.id, 1)}
                                >
                                  <ArrowDownIcon />
                                  {say('Down')}
                                </button>
                                <button
                                  type="button"
                                  aria-label={say('Duplicate {name}', { name })}
                                  className={sectionAction}
                                  onClick={() => duplicate(block)}
                                >
                                  <CopyIcon />
                                  {say('Duplicate')}
                                </button>
                                <button
                                  type="button"
                                  aria-label={say('Remove {name}', { name })}
                                  className={buttonClasses(
                                    'quiet',
                                    'hover:text-lv-danger ml-auto px-3'
                                  )}
                                  onClick={() => void removeSection(block.id)}
                                >
                                  <TrashIcon />
                                  {say('Remove')}
                                </button>
                              </div>
                            )}
                          </div>
                        ) : null}
                        {/* One Levuche doesn't offer, on an old draft:
                            nothing to set, only to remove (`not-offered`). */}
                        {open && !info ? (
                          <div
                            id={`section-${block.id}`}
                            data-section-not-offered
                            className="border-lv-line flex flex-col gap-3 border-t p-4"
                          >
                            <p className="m-0">
                              This section isn’t offered, so it can’t go on your
                              live page.
                            </p>
                            {readOnly ? null : (
                              <button
                                type="button"
                                aria-label={say('Remove {name}', { name })}
                                className={buttonClasses(
                                  'outline',
                                  'self-start px-3'
                                )}
                                onClick={() => void removeSection(block.id)}
                              >
                                <TrashIcon />
                                Remove
                              </button>
                            )}
                          </div>
                        ) : null}
                      </li>
                    );
                  })}
                </ol>
                {blocks.length === 0 ? (
                  <p className="text-lv-text-2 text-app-body m-0">
                    {say('Your page is empty. Add a section to start.')}
                  </p>
                ) : null}
                {readOnly ? null : (
                  <button
                    type="button"
                    className="border-lv-line-strong text-lv-link text-app-body-strong [@media(hover:hover)]:hover:border-lv-link [@media(hover:hover)]:hover:bg-lv-brand-soft/40 rounded-app-lg focus-visible:outline-lv-focus flex min-h-12 cursor-pointer items-center justify-center gap-2 border border-dashed bg-transparent px-3 font-[inherit] transition-colors duration-(--lv-duration-fast) focus-visible:outline-2 focus-visible:outline-offset-2"
                    onClick={() => openAdd()}
                  >
                    <PlusIcon />
                    {say('Add a section')}
                  </button>
                )}
              </section>
            )}
          </div>
        </div>

        <section
          aria-labelledby="editor-preview"
          data-editor-docked={docked || undefined}
          className={`flex min-w-0 flex-1 scroll-mt-4 flex-col gap-4 lg:sticky lg:top-4 ${
            view === 'edit' ? 'max-lg:hidden' : ''
          }`}
        >
          <div className="min-h-app-control flex flex-wrap items-center justify-between gap-2">
            <h2
              id="editor-preview"
              className="font-app-display text-app-heading text-lv-text m-0 scroll-mt-4 font-semibold"
            >
              {say('Preview')}
            </h2>
            {!readOnly && frame === 'beside' ? (
              <button
                type="button"
                aria-pressed={arranging}
                data-arrange-toggle
                className={buttonClasses(arranging ? 'primary' : 'outline')}
                onClick={() => setArranging((was) => !was)}
              >
                {say(arranging ? 'Done arranging' : 'Arrange')}
              </button>
            ) : null}
            {views.length > 0 && !arrangingHere ? (
              <div className="flex items-center gap-2">
                <label
                  htmlFor="editor-preview-state"
                  className="font-semibold whitespace-nowrap"
                >
                  {say('Show as')}
                </label>
                <select
                  id="editor-preview-state"
                  data-preview-state
                  className={control}
                  value={viewing?.value ?? 'all'}
                  onChange={(event) => setStateView(event.target.value)}
                >
                  {views.map((one) => (
                    <option key={one.value} value={one.value}>
                      {one.label}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}
            {/* On every editor, phones and tablets too (#1188): a tablet or
                computer page is drawn at its true width and zoomed to fit. */}
            <div
              role="group"
              aria-label={say('Screen')}
              className="bg-lv-surface-2 rounded-app-md flex gap-0.5 p-0.5"
            >
              {(Object.keys(SCREENS) as Screen[]).map((key) => {
                const Icon = SCREENS[key].icon;
                return (
                  <IconButton
                    key={key}
                    label={say(SCREENS[key].label)}
                    aria-pressed={!showsSideBySide && screen === key}
                    look={
                      !showsSideBySide && screen === key ? 'primary' : 'quiet'
                    }
                    side="bottom"
                    className="border-0 shadow-none hover:shadow-none"
                    icon={<Icon />}
                    onClick={() => {
                      setScreen(key);
                      setSideBySide(false);
                    }}
                  />
                );
              })}
              {sideBySideFits && !arrangingHere ? (
                <IconButton
                  label={say('Every screen side by side')}
                  aria-pressed={sideBySide}
                  data-side-by-side-toggle
                  look={sideBySide ? 'primary' : 'quiet'}
                  side="bottom"
                  className="border-0 shadow-none hover:shadow-none"
                  icon={<ScreensIcon />}
                  onClick={() => setSideBySide((was) => !was)}
                />
              ) : null}
            </div>
          </div>
          {/* Where a section went when it was moved or resized on the page. */}
          <p role="status" className="sr-only" data-place-said>
            {placeSaid}
          </p>
          <p
            role="status"
            data-send-note
            className={
              sendPressed ? 'text-lv-text-2 text-app-small m-0 mb-3' : 'sr-only'
            }
          >
            {sendPressed
              ? say(
                  'Forms send only on your live page. Nothing was sent from here.'
                )
              : ''}
          </p>
          <div className="bg-lv-surface-2 border-lv-line rounded-app-lg border p-2 sm:p-4">
            <div
              ref={previewBox}
              data-preview-screen={showsSideBySide ? 'all' : screen}
              data-hover-preview={flash?.id === 'page' ? flash.how : undefined}
              onClickCapture={pressedSend}
              onSubmitCapture={pressedSend}
              data-grid-screen={arrangeHere ? gridScreen : undefined}
              className="bg-lv-surface rounded-app-md shadow-app-md mx-auto w-full [scrollbar-gutter:stable] overflow-x-auto text-base transition-[max-width] duration-200 motion-reduce:transition-none lg:max-h-[calc(100dvh-7rem)] lg:overflow-y-auto"
              style={{
                maxWidth: showsSideBySide ? undefined : SCREENS[screen].width,
              }}
            >
              {arrangingHere ? (
                <ArrangeBoard
                  sections={onGrid().map((section) => {
                    const block = blocks.find((b) => b.id === section.id);
                    return {
                      ...section,
                      name: say(
                        blockPanel(block?.type ?? '')?.label ?? 'Section'
                      ),
                      ...sectionHint(block?.props),
                    };
                  })}
                  layouts={layouts}
                  rows={gridRows}
                  screen={screen}
                  onScreen={setScreen}
                  onChange={changeLayout}
                  pageWidth={design.width}
                  onDone={() => setArranging(false)}
                />
              ) : (
                <EditorPreview
                  blocks={blocks}
                  atOnce={atOnce}
                  theme={theme}
                  words={pageWords}
                  frame={frame}
                  layouts={layouts}
                  gridScreen={gridScreen}
                  rows={gridRows}
                  stylePreviews={stylePreviews}
                  productsPicked={productsPicked}
                  items={publishing.selling?.items}
                  stateView={stateView}
                  selected={selected}
                  readOnly={readOnly}
                  screens={showsSideBySide ? EVERY_SCREEN : undefined}
                  width={trueWidth}
                  zoom={trueWidth ? fit : undefined}
                  actions={previewActions}
                />
              )}
            </div>
          </div>
        </section>
      </div>

      {readOnly ? null : (
        <>
          <Sheet
            ref={addSheet}
            id="add-section"
            title={say('Add a section')}
            side
            onClose={() => setAddingAfter(null)}
            under={
              addingAfter && blocks.some((b) => b.id === addingAfter) ? (
                <p className="text-lv-text-2 m-0" data-add-after>
                  It goes below{' '}
                  {blockPanel(
                    blocks.find((b) => b.id === addingAfter)?.type ?? ''
                  )?.label ?? 'the section you picked'}
                  .
                </p>
              ) : null
            }
          >
            <form
              noValidate
              className="flex flex-wrap items-end gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                submitLinkField();
              }}
            >
              <div className="flex min-w-48 flex-1 flex-col gap-1.5">
                <label htmlFor="paste-link" className="font-semibold">
                  {say('Paste a link')}
                </label>
                <input
                  ref={linkFieldRef}
                  id="paste-link"
                  type="url"
                  inputMode="url"
                  autoComplete="off"
                  placeholder="https://"
                  value={linkField}
                  aria-invalid={linkFieldError || undefined}
                  aria-describedby="paste-link-help"
                  onChange={(event) => {
                    setLinkField(event.target.value);
                    setLinkFieldError(false);
                  }}
                  onPaste={(event) => {
                    const text = pastedText(event.clipboardData);
                    if (pasteLink(text, null)) {
                      event.preventDefault();
                      setLinkField('');
                      setLinkFieldError(false);
                      addSheet.current?.close();
                    }
                  }}
                  className="min-h-app-control border-lv-line-strong bg-lv-surface text-lv-text hover:border-lv-link aria-invalid:border-lv-danger rounded-app-md sm:text-app-body w-full border px-3 text-base transition-colors"
                />
              </div>
              <button type="submit" className={buttonClasses('outline')}>
                <LinkIcon />
                {say('Add from link')}
              </button>
              <p
                id="paste-link-help"
                role={linkFieldError ? 'alert' : undefined}
                className={
                  linkFieldError
                    ? 'text-lv-danger text-app-small m-0 w-full font-semibold'
                    : 'text-lv-text-2 text-app-small m-0 w-full'
                }
              >
                {say(
                  linkFieldError
                    ? 'That isn’t a full link. Paste one that starts with https://.'
                    : 'A video, song, profile or any page. You can also paste a link anywhere on the editor.'
                )}
              </p>
            </form>
            <p className="text-lv-text-2 text-app-small m-0">
              <Sentence
                text={say('Or {gallery}, copy one’s link and paste it here.')}
                slots={{
                  gallery: (
                    <a
                      href={galleryUrl}
                      target="_blank"
                      rel="noopener"
                      className="text-lv-link font-semibold underline-offset-4 hover:underline"
                    >
                      {say('browse every section in the gallery')}
                    </a>
                  ),
                }}
              />
            </p>
            {/* Every section with its drawing: only once it's opened. */}
            {addOpened ? (
              <SectionPicker
                key={addOpened}
                selling={selling}
                without={withoutSections}
                onPick={addPicked}
              />
            ) : null}
          </Sheet>

          <Sheet
            ref={publishSheet}
            id="publish-page"
            title={say(
              publishWord === 'Publish' ? 'Publish your page' : publishWord
            )}
          >
            {status === 'paused' || publishing.showcase ? null : (
              <AccessibilityList
                notes={notes}
                workspaceId={workspaceId}
                onOpen={openNote}
              />
            )}
            {status === 'paused' ? (
              <p className="m-0">
                The Levuche team paused this page after a report, so it
                can&apos;t be published.{' '}
                <Link
                  href={`/sites/${workspaceId}`}
                  className="text-lv-link font-semibold underline-offset-4 hover:underline"
                >
                  See why, and ask us to look again
                </Link>
              </p>
            ) : publishing.showcase ? (
              <div className="flex flex-col gap-3" data-showcase-publish>
                <p className="m-0">
                  This page is a showcase, so there&apos;s nothing to publish or
                  pay for. Every change you save shows on its share link
                  straight away. The page goes live only after the creator
                  claims it and pays for it themselves.
                </p>
                <Link
                  href="/staff/showcases"
                  className={buttonClasses('outline', 'self-start')}
                >
                  Open Showcases
                </Link>
              </div>
            ) : publishing.severalPages ? (
              <div className="flex flex-col gap-3" data-several-pages>
                <p className="m-0">
                  {changes
                    ? 'All your pages go live together. Look over what changed on each before you publish.'
                    : 'Nothing has changed since you last published. Your site is up to date.'}
                </p>
                <Link
                  href={`/sites/${workspaceId}/publish`}
                  className={buttonClasses('primary', 'self-start')}
                >
                  {changes ? 'Look over and publish' : 'See your live site'}
                </Link>
              </div>
            ) : sellingCheck.state === 'cant-check' ? (
              <SellingCantCheck retry={`/sites/${workspaceId}/edit`} />
            ) : blocks.length === 0 ||
              fixes.length ||
              designFixes.length ||
              sellingHeld ? (
              <>
                <p className="m-0">
                  {say(
                    'Fix these first. Nothing changes for visitors until you publish.'
                  )}
                </p>
                <ul className="m-0 flex flex-col gap-3 pl-5">
                  {blocks.length === 0 ? (
                    <li data-needs-fix>
                      {say('Add at least one section to your page.')}
                    </li>
                  ) : null}
                  {fixes.map((fix) => (
                    <li key={fix.id} data-needs-fix>
                      <span className="font-semibold">{say(fix.label)}:</span>{' '}
                      {fix.problems
                        .map((one) => sayProblem(one, say))
                        .join(' ')}{' '}
                      <button
                        type="button"
                        className="text-lv-link cursor-pointer border-0 bg-transparent p-0 font-[inherit] font-semibold underline-offset-4 hover:underline"
                        onClick={() => {
                          publishSheet.current?.close();
                          showSettings(fix.id);
                        }}
                      >
                        {say('Fix {name}', {
                          name: say(fix.label).toLowerCase(),
                        })}
                      </button>
                    </li>
                  ))}
                  {designFixes.length ? (
                    <li data-needs-fix>
                      <span className="font-semibold">Design:</span>{' '}
                      {designFixes.join(' ')}{' '}
                      <button
                        type="button"
                        className="text-lv-link cursor-pointer border-0 bg-transparent p-0 font-[inherit] font-semibold underline-offset-4 hover:underline"
                        onClick={() => {
                          publishSheet.current?.close();
                          chooseTab('design');
                        }}
                      >
                        Fix design
                      </button>
                    </li>
                  ) : null}
                  <SellingLines
                    check={sellingCheck}
                    context={publishing.selling}
                    workspaceId={workspaceId}
                    onOpenSection={(id) => {
                      publishSheet.current?.close();
                      showSettings(id);
                    }}
                  />
                </ul>
              </>
            ) : !paid ? (
              <>
                <p className="m-0">
                  {say(
                    'Building your page and previewing it are free. To put it at your link for everyone to see, buy your page first.'
                  )}
                </p>
                {canPublish ? (
                  <PreviewButton workspaceId={workspaceId} look="link" />
                ) : null}
                <Link
                  href={`/sites/${workspaceId}/publish`}
                  className={buttonClasses('primary', 'self-start')}
                >
                  {say('Buy your page')}
                </Link>
              </>
            ) : !changes ? (
              <p className="m-0">
                {say(
                  'Nothing has changed since you last published. Your page is up to date.'
                )}
              </p>
            ) : publishing.byAgents ? (
              <div className="flex flex-col gap-3" data-agent-changes>
                <p className="m-0">
                  An AI assistant changed this draft. Look over what it changed,
                  and where its links go, before you publish.
                </p>
                <Link
                  href={`/sites/${workspaceId}/publish`}
                  className={buttonClasses('primary', 'self-start')}
                >
                  Look over the changes
                </Link>
              </div>
            ) : (
              <>
                <form action={publishSite} className="flex flex-col gap-3">
                  <TeammatesNote note={publishing.teammates} />
                  <input type="hidden" name="workspaceId" value={workspaceId} />
                  {sellingCheck.state === 'free' ? null : (
                    <input
                      type="hidden"
                      name="sellingSeen"
                      value={salesSeen(sellingCheck)}
                    />
                  )}
                  <PayoutsPaused
                    check={sellingCheck}
                    workspaceId={workspaceId}
                  />
                  {status === 'offline' ? (
                    <p className="m-0">
                      Your page is taken down, so visitors see this version once
                      you put it back.
                    </p>
                  ) : (
                    <p className="m-0">
                      {say(
                        published
                          ? 'Visitors see your changes as soon as you update.'
                          : 'Your page goes up at your link for anyone to see.'
                      )}
                    </p>
                  )}
                  <SellingSummary
                    check={sellingCheck}
                    workspaceId={workspaceId}
                  />
                  <PolicyPins
                    workspaceId={workspaceId}
                    policies={publishing.policies}
                  />
                  <div className="flex flex-col gap-1.5">
                    <label
                      htmlFor="publish-sheet-note"
                      className="font-semibold"
                    >
                      {say('What changed? (optional)')}
                    </label>
                    <input
                      id="publish-sheet-note"
                      name="note"
                      maxLength={200}
                      aria-describedby="publish-sheet-note-help"
                      className="min-h-app-control border-lv-line-strong bg-lv-surface text-lv-text rounded-app-md sm:text-app-body w-full border px-3 text-base"
                    />
                    <p
                      id="publish-sheet-note-help"
                      className="text-lv-text-2 text-app-small m-0"
                    >
                      {say('Kept with your earlier versions, in Settings.')}
                    </p>
                  </div>
                  <PressOnce
                    disabled={!settled}
                    className={buttonClasses('primary', 'self-start')}
                    busy={say('Publishing…')}
                  >
                    {say(
                      settled
                        ? publishLabel(sellingCheck, publishWord)
                        : 'Saving your last change…'
                    )}
                  </PressOnce>
                  {published ? (
                    <p className="text-lv-text-2 text-app-small m-0">
                      Don’t want some of these changes?{' '}
                      <Link
                        href={`/sites/${workspaceId}/publish#changes`}
                        className="text-lv-link font-semibold underline-offset-4 hover:underline"
                      >
                        See what changed on Publish
                      </Link>
                      , where you can discard any or all of them.
                    </p>
                  ) : null}
                </form>
                {/* Beside the form, never in it: it's a form of its own. */}
                {canPublish ? (
                  <PreviewButton workspaceId={workspaceId} look="link" />
                ) : null}
              </>
            )}
          </Sheet>

          {linkMenu ? (
            <LinkMenu
              key={linkMenu.id}
              link={linkMenu.link}
              choices={linkMenu.choices}
              onPick={(choice) => {
                void addFromLink(choice);
                closeLinkMenu();
              }}
              onClose={closeLinkMenu}
            />
          ) : null}
          <PastedNotice
            onDismiss={() => setPasted(null)}
            actions={
              pastedNote?.kind === 'deleted' ? (
                <button
                  type="button"
                  aria-label={say('Undo removing {name}', {
                    name: say(pastedNote.label),
                  })}
                  className={buttonClasses('outline', 'px-3')}
                  onClick={() => void undoPaste()}
                >
                  {say('Undo')}
                </button>
              ) : pastedNote?.kind === 'added' ? (
                <>
                  {pastedNote.needs ? (
                    <button
                      type="button"
                      className={buttonClasses('quiet', 'px-3')}
                      onClick={() =>
                        openSection(pastedNote.id, pastedNote.needs?.name ?? '')
                      }
                    >
                      Add {pastedNote.needs.label.toLowerCase()}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    aria-label={say('Undo adding {name}', {
                      name: say(pastedNote.label),
                    })}
                    className={buttonClasses('outline', 'px-3')}
                    onClick={() => void undoPaste()}
                  >
                    {say('Undo')}
                  </button>
                </>
              ) : null
            }
          >
            {linkMenu
              ? null
              : pastedNote?.kind === 'added'
                ? pastedNote.reading === 'busy'
                  ? `Added ${pastedNote.label}. Reading ${pastedNote.from ? `it from ${pastedNote.from.site}` : 'the page'}…`
                  : pastedNote.reading === 'filled'
                    ? `Added ${pastedNote.label}, filled in from ${pastedNote.from?.site ?? 'the page'}.`
                    : pastedNote.reading === 'failed'
                      ? pastedNote.from
                        ? `Added ${pastedNote.label}. It couldn’t be read from ${pastedNote.from.site}, so choose ${pastedNote.from.button} in it.`
                        : `Added ${pastedNote.label}. The page couldn’t be read, so check its title.`
                      : say('Added {name}.', { name: say(pastedNote.label) })
                : pastedNote?.kind === 'removed' ||
                    pastedNote?.kind === 'deleted'
                  ? say('Removed {name}.', { name: say(pastedNote.label) })
                  : pastedNote?.kind === 'opening'
                    ? `Opening the ${pastedNote.service} Share link…`
                    : pastedNote?.kind === 'unopened'
                      ? `That ${pastedNote.service} Share link couldn’t be opened. Open it, then paste the full link from your browser.`
                      : null}
          </PastedNotice>
        </>
      )}
    </div>
  );
}

/**
 * A section's own help (#470): its page in levuche.com's component
 * gallery, in a new tab, so the panel stays as it was. Nothing for a
 * section with no page there (src/lib/section-help.ts).
 */
function SectionHelp({ type, name }: { type: string; name: string }) {
  const href = sectionHelpHref(galleryUrl, type);
  const say = useSay();
  if (!href) return null;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener"
      data-section-help={type}
      aria-label={`${say('Help with this section')}: ${name}, levuche.com ${say('(opens in a new tab)')}`}
      className="text-lv-link text-app-small inline-flex items-center gap-1.5 self-start font-semibold underline-offset-4 hover:underline"
    >
      <HelpIcon aria-hidden />
      {say('Help with this section')}
    </a>
  );
}

/** Whether the editor is wide enough (1024 px) to show the preview beside the sections. */
function useWideEditor() {
  return useSyncExternalStore(
    (change) => {
      const media = window.matchMedia('(min-width: 64rem)');
      media.addEventListener('change', change);
      return () => media.removeEventListener('change', change);
    },
    () => window.matchMedia('(min-width: 64rem)').matches,
    () => false
  );
}
