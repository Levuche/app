import { PreviewMode } from '@levuche/ui';
import { CreatorPage } from '@/components/creator-page';
import { pageBlocks } from '@/components/page-blocks';
import { isSellingBlock } from '@/lib/blocks';
import { readDesign } from '@/lib/design';
import { pageTheme } from '@/lib/page-fonts';
import { wordsForPage } from '@/lib/page-words';
import type { InspiredSource } from '@/lib/inspired';
import { leftOutOfShowcase } from '@/lib/showcase';

/** The phone width the page is drawn at, as an example's picture is. */
const PHONE_WIDTH = 390;

/**
 * A live page's home page as its visitors see it on a phone, scaled into a
 * `width` by `height` box, for the "Inspired by @handle" screens (#8). Only
 * a picture: inert and hidden from screen readers, so the screen names the
 * page in words. Sections that would collect or sell for that creator are
 * left out, as on a showcase.
 */
export async function InspiredPreview({
  source,
  width,
  height,
}: {
  source: InspiredSource;
  width: number;
  height: number;
}) {
  const scale = width / PHONE_WIDTH;
  const blocks = source.home.blocks.filter(
    (block) => !leftOutOfShowcase(block.type) && !isSellingBlock(block.type)
  );
  const theme = pageTheme(readDesign(source.theme), blocks);
  const words = await wordsForPage(theme);
  return (
    <div
      aria-hidden
      inert
      data-inspired-preview
      className="border-lv-line shadow-app-lg relative shrink-0 overflow-hidden rounded-[24px] border text-base"
      style={{
        width: width + 4,
        // A parent can make it shorter with --preview-h (the phone's
        // Make a page like this one, #949); the page is cut at the foot.
        height: `var(--preview-h, ${height + 4}px)`,
        background: theme?.colors?.bg,
      }}
    >
      <div
        className="origin-top-left"
        style={{
          width: PHONE_WIDTH,
          height: height / scale,
          transform: `scale(${scale})`,
        }}
      >
        <PreviewMode>
          <CreatorPage
            preview
            blocks={pageBlocks(blocks, undefined, { forVisitors: true })}
            frame={source.home.frame}
            theme={theme}
            words={words}
          />
        </PreviewMode>
      </div>
    </div>
  );
}
