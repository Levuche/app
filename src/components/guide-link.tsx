'use client';

import Link from 'next/link';
import { HelpIcon } from '@/components/app-icons';
import { useHelpPanel } from '@/components/help-panel';
import { buttonClasses } from '@/lib/button';
import type { GuideSlug } from '@/lib/help-guides';

/**
 * A screen's link to its help guide (#37): a quiet "Help" button that
 * screen readers hear with the guide's title. It opens the guide in the
 * help panel, beside the screen (help-panel.tsx); a new tab, or a click
 * with a key held, still opens /help/<slug> as a page. Nothing shows if
 * the guide is gone.
 */
export function GuideLink({
  guide,
  place,
  className,
}: {
  guide: GuideSlug;
  /**
   * A heading's id in the guide, to open it at this screen's part
   * (app#1040). Without one, or if the guide has no such heading, the
   * guide opens at its top.
   */
  place?: string;
  className?: string;
}) {
  const help = useHelpPanel();
  const found = help?.guides.find((one) => one.slug === guide);
  if (!found) return null;
  const at =
    place &&
    found.blocks.some((block) => block.type === 'heading' && block.id === place)
      ? place
      : undefined;
  return (
    <Link
      href={`/help/${found.slug}${at ? `#${at}` : ''}`}
      aria-label={`Help: ${found.title}`}
      aria-haspopup="dialog"
      data-guide-link={found.slug}
      className={buttonClasses('quiet', className)}
      onClick={(event) => {
        if (
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey
        )
          return;
        event.preventDefault();
        help?.openHelp(found.slug, event.currentTarget, at);
      }}
    >
      <HelpIcon />
      Help
    </Link>
  );
}
