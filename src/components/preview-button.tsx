'use client';

import { useSay } from '@/components/app-words';
import { buttonClasses } from '@/lib/button';
import { EyeIcon } from './app-icons';
import { Tip } from './app-ui/tooltip';

/**
 * Preview: opens the draft as visitors would see it, in a new tab, at its
 * preview link, making one for a day when none is working
 * (sites/[workspaceId]/preview/route.ts). A plain form, so it works before the page's script
 * has loaded and never asks for payment. Show it only to someone who may
 * publish the page, and never on a showcase.
 */
export function PreviewButton({
  workspaceId,
  pageId,
  look = 'button',
  className,
}: {
  workspaceId: string;
  /** The page to open, on a site with several; Home when left out. */
  pageId?: string;
  /** A button beside Publish, or a line of text where a step is explained. */
  look?: 'button' | 'link';
  className?: string;
}) {
  const say = useSay();
  return (
    <form
      method="post"
      action={`/sites/${workspaceId}/preview`}
      target="_blank"
      data-preview-form
      className="contents"
    >
      {pageId ? <input type="hidden" name="page" value={pageId} /> : null}
      {look === 'link' ? (
        <button
          type="submit"
          data-open-preview
          className={`text-lv-link cursor-pointer border-0 bg-transparent p-0 text-left font-[inherit] font-semibold underline-offset-4 hover:underline ${className ?? ''}`}
        >
          {say('Preview your page first')}
          <span className="sr-only"> {say('(opens in a new tab)')}</span>
        </button>
      ) : (
        // On phones the word hides, so the page's name keeps its room
        // beside it; the tooltip names it then.
        <Tip label={say('Preview')} side="bottom" whenWordsHidden>
          <button
            type="submit"
            data-open-preview
            aria-label={`${say('Preview')} ${say('(opens in a new tab)')}`}
            className={buttonClasses('outline', 'px-2.5 sm:px-3')}
          >
            <EyeIcon />
            <span className="max-sm:sr-only" data-tip-words>
              {say('Preview')}
            </span>
          </button>
        </Tip>
      )}
    </form>
  );
}
