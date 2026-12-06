import {
  overlayName,
  pageOverlays,
  withoutEmptyOverlays,
  type BlockKind,
  type LinkOverlay,
} from '@levuche/ui';
import { blockPanel, isSellingBlock, readyProps } from './blocks.ts';

/*
 * Sheets and pop-ups over a page (C6 of the Gui Paulino clone test): any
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
}

/**
 * The sections drawn at all, in page order, each with its pop-up name. In
 * the editor (`inEditor`) unfinished and selling sections are kept, to show
 * where they go. A link whose sheet or pop-up would have nothing in it
 * goes to its address as usual, so no button opens nothing. Only `#name`
 * can have sections: a page has no other pages to open over it yet.
 */
export function readyBlocks(
  blocks: readonly { id: string; type: string; props: unknown }[],
  inEditor: boolean
): ReadyBlock[] {
  const ready = blocks.flatMap((block): ReadyBlock[] => {
    const panel = blockPanel(block.type);
    if (!panel) return [];
    if (isSellingBlock(block.type) && !inEditor) return [];
    const { props, missing } = readyProps(block.type, block.props);
    if (missing.length && !inEditor) return [];
    return [
      {
        id: block.id,
        type: block.type,
        kind: panel.kind,
        props,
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
