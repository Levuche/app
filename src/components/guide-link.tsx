'use client';

import Link from 'next/link';
import { HelpIcon } from '@/components/app-icons';
import { useSay } from '@/components/app-words';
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
   * (app#1040). Without one the guide opens at its top.
   */
  place?: string;
  className?: string;
}) {
  const say = useSay();
  const help = useHelpPanel();
  const found = help?.guides.find((one) => one.slug === guide);
  if (!found) return null;
  return (
    <Link
      href={`/help/${found.slug}${place ? `#${place}` : ''}`}
      aria-label={`${say('Help')}: ${found.title}`}
      aria-haspopup="dialog"
      data-guide-link={found.slug}
      className={buttonClasses('quiet', className)}
      onPointerEnter={() => help?.fetchGuides()}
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
        help?.openHelp(found.slug, event.currentTarget, place);
      }}
    >
      <HelpIcon />
      {say('Help')}
    </Link>
  );
}
