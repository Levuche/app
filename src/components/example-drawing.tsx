'use client';

import {
  PreviewMode,
  examplePicturesFrom,
  exampleTheme,
  type Example,
} from '@levuche/ui';
import { CreatorPage } from '@/components/creator-page';
import { pageBlocks } from '@/components/page-blocks';
import { examplePicturesOrigin } from '@/lib/site';

/** An example's page as levuche.com draws it, for ExampleThumb's box. */
export function ExampleDrawing({ example }: { example: Example }) {
  return (
    <PreviewMode>
      <CreatorPage
        blocks={pageBlocks(
          examplePicturesFrom(example.blocks, examplePicturesOrigin).map(
            (block, index) => ({
              id: `${example.slug}-${index}`,
              ...block,
            })
          )
        )}
        frame="column"
        theme={exampleTheme(example)}
        preview
      />
    </PreviewMode>
  );
}
