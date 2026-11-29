import Link from 'next/link';
import { HelpIcon } from '@/components/app-icons';
import { buttonClasses } from '@/lib/button';
import { findGuide, type GuideSlug } from '@/lib/help-guides';

/**
 * A screen's link to its help guide (#37): a quiet "Help" button that
 * screen readers hear with the guide's title. Nothing shows if the guide
 * is gone.
 */
export function GuideLink({
  guide,
  className,
}: {
  guide: GuideSlug;
  className?: string;
}) {
  const found = findGuide(guide);
  if (!found) return null;
  return (
    <Link
      href={`/help/${found.slug}`}
      aria-label={`Help: ${found.title}`}
      data-guide-link={found.slug}
      className={buttonClasses('quiet', className)}
    >
      <HelpIcon />
      Help
    </Link>
  );
}
