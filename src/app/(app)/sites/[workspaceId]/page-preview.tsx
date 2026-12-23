'use client';

import { PreviewMode, type SiteTheme } from '@levuche/ui';
import { CreatorPage } from '@/components/creator-page';
import { pageBlocks, type SectionSale } from '@/components/page-blocks';
import { usePageLanguageWords } from '@/hooks/use-page-language-words';
import type { Block } from '@/lib/db';
import type { PageFrame } from '@/lib/page-layout';

/** The phone width the page is drawn at, the same as the editor's phone preview. */
const PHONE_WIDTH = 390;
/** The width inside the overview's 300px preview column, less its 2px border. */
const BOX_WIDTH = 296;
const BOX_HEIGHT = 516;
const SCALE = BOX_WIDTH / PHONE_WIDTH;

/**
 * A small look at the draft on a phone, on the overview, so a creator sees
 * their page without opening the editor. The page is drawn at a real phone's
 * width and scaled down to fit, so lines wrap as they do on a phone rather
 * than in the narrower column. It's only a picture: nothing in it can be
 * pressed or reached with the keyboard, and screen readers skip it (it's
 * inert and hidden from them).
 */
export function PagePreview({
  blocks,
  frame,
  theme,
  sales,
}: {
  blocks: Pick<Block, 'id' | 'type' | 'props'>[];
  frame: PageFrame;
  /** The page's design (#3), as designTheme gives it. */
  theme?: SiteTheme;
  /**
   * The live version's sections on sale, at their confirmed prices
   * (previewSales). Selling sections are drawn either way (#1280): those
   * not in here read "Not on sale yet", as in the editor.
   */
  sales?: Readonly<Record<string, SectionSale>>;
}) {
  const words = usePageLanguageWords(theme?.language);
  return (
    <div
      aria-hidden
      inert
      data-overview-preview
      className="border-lv-line relative h-[520px] w-[300px] overflow-hidden rounded-[28px] border text-base"
    >
      <div
        className="origin-top-left"
        style={{
          width: PHONE_WIDTH,
          height: BOX_HEIGHT / SCALE,
          transform: `scale(${SCALE})`,
        }}
      >
        <PreviewMode>
          <CreatorPage
            blocks={pageBlocks(blocks, undefined, { preview: true, sales })}
            frame={frame}
            theme={theme}
            words={words}
            preview
          />
        </PreviewMode>
      </div>
    </div>
  );
}
