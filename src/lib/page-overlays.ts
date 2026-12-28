import {
  embedFor,
  overlayName,
  pageOverlays,
  playsInPage,
  withoutEmptyOverlays,
  youtubeId,
  type BlockKind,
  type LinkOverlay,
} from '@levuche/ui';
import { blockPanel, isSellingBlock, readyProps, sellsHere } from './blocks.ts';
import {
  PRODUCT_CURRENCY_SHOWN,
  PRODUCT_LENGTH_SHOWN,
  PRODUCT_MEMBERSHIP_SHOWN,
  PRODUCT_PRICE_SHOWN,
  PRODUCT_SERVICE_SHOWN,
} from './selling/products.ts';

/*
 * Sheets and pop-ups over a page (C6 of the reference page rebuild test): any
 * link can open, over the page, the sections set to show in the pop-up of
 * the name it links to (`#guides`). ui draws the link as a button and the
 * pop-up as the browser's own dialog, with no script; the page's part is
 * to take those sections off the page and put them in their pop-up.
 */

/** A saved section, checked by readyProps, and the pop-up it shows in. */
export interface ReadyBlock {
  id: string;
  type: string;
  kind: BlockKind;
  props: Record<string, unknown>;
  /** What's still empty; never anything outside the editor. */
  missing: string[];
  /** The name of the sheet or pop-up it shows in, or '' on the page. */
  overlay: string;
  /**
   * A Booking section with a product (#369), which its type alone doesn't
   * say; a selling section (isSellingBlock) always sells.
   */
  sells?: true;
}

/**
 * The sections drawn at all, in page order, each with its pop-up name. In
 * the editor (`inEditor`) unfinished and selling sections are kept, to show
 * where they go; outside it, a selling section only while it's on sale. A link whose sheet or pop-up would have nothing in it
 * goes to its address as usual, so no button opens nothing. Only `#name`
 * can have sections: a page has no other pages to open over it yet.
 */
export function readyBlocks(
  blocks: readonly { id: string; type: string; props: unknown }[],
  inEditor: boolean,
  /**
   * The selling sections on sale (#190), by id: outside the editor, only
   * these selling sections are kept. None by default.
   */
  onSale: ReadonlySet<string> = new Set()
): ReadyBlock[] {
  const ready = blocks.flatMap((block): ReadyBlock[] => {
    const panel = blockPanel(block.type);
    if (!panel) return [];
    const sells = sellsHere(block);
    if (sells && !inEditor && !onSale.has(block.id)) return [];
    const ready = readyProps(block.type, block.props);
    const { missing } = ready;
    if (missing.length && !inEditor) return [];
    // The picked product's price the editor drew in (#188) isn't a panel
    // field, so readyProps leaves it out: a selling section keeps it.
    // So is a Tip jar's currency (#361), a service's packages (#348) and a
    // membership's tiers (#346).
    const saved =
      block.props && typeof block.props === 'object'
        ? (block.props as Record<string, unknown>)
        : {};
    const shownPrice = saved[PRODUCT_PRICE_SHOWN];
    const shownCurrency = saved[PRODUCT_CURRENCY_SHOWN];
    const shownService = saved[PRODUCT_SERVICE_SHOWN];
    const shownMembership = saved[PRODUCT_MEMBERSHIP_SHOWN];
    const props =
      sells && typeof shownPrice === 'string'
        ? {
            ...ready.props,
            [PRODUCT_PRICE_SHOWN]: shownPrice,
            ...(typeof shownCurrency === 'string'
              ? { [PRODUCT_CURRENCY_SHOWN]: shownCurrency }
              : {}),
            ...(typeof saved[PRODUCT_LENGTH_SHOWN] === 'string'
              ? { [PRODUCT_LENGTH_SHOWN]: saved[PRODUCT_LENGTH_SHOWN] }
              : {}),
            ...(shownService ? { [PRODUCT_SERVICE_SHOWN]: shownService } : {}),
            ...(shownMembership
              ? { [PRODUCT_MEMBERSHIP_SHOWN]: shownMembership }
              : {}),
          }
        : ready.props;
    return [
      {
        id: block.id,
        type: block.type,
        kind: panel.kind,
        props,
        ...(sells && !isSellingBlock(block.type)
          ? { sells: true as const }
          : {}),
        missing,
        overlay: overlayName(props.overlay),
      },
    ];
  });
  const shown = new Set(
    ready
      .filter((block) => block.overlay && !block.missing.length)
      .map((block) => `#${block.overlay}`)
  );
  return ready.map((block) => {
    const props = withoutEmptyOverlays(block.props, (target) =>
      shown.has(target)
    );
    return props === block.props ? block : { ...block, props };
  });
}

/**
 * The sheets and pop-ups a page's links open, each with the sections it
 * holds, in page order. Empty when no link opens one.
 */
export function overlaySheets(
  ready: readonly ReadyBlock[]
): { overlay: LinkOverlay; blocks: ReadyBlock[] }[] {
  return pageOverlays(ready).flatMap((overlay) => {
    const inside = ready.filter(
      (block) => !block.missing.length && `#${block.overlay}` === overlay.target
    );
    return inside.length ? [{ overlay, blocks: inside }] : [];
  });
}

/** The player sections, each with the setting that holds what it plays. */
const PLAYERS: Readonly<Record<string, string>> = {
  'youtube-video': 'video',
  'spotify-embed': 'url',
  'soundcloud-embed': 'url',
  'apple-music-embed': 'url',
  'deezer-embed': 'url',
  'amazon-music-embed': 'url',
  'tiktok-video': 'url',
  'instagram-post': 'url',
  'link-embed': 'url',
};

/**
 * Whether a section plays right on a live page, on the page itself or in
 * its sheet or pop-up (ui#364, app#996; in place since ui 0.30.0, #1223):
 * a player whose link is one of the players that may load there (ui's
 * IN_PAGE_PLAYER_ORIGINS). Any other player (Twitch, whose player needs
 * the page's host) shows a cover that opens the player's own site.
 */
export function playsInOverlay(
  type: string,
  props: Record<string, unknown>
): boolean {
  const key = PLAYERS[type];
  const link = key ? props[key] : undefined;
  if (typeof link !== 'string' || !link.trim()) return false;
  if (type === 'youtube-video') return youtubeId(link) !== null;
  const embed = embedFor(link, { youtubeId });
  return Boolean(embed && playsInPage(embed.src));
}
