import Link from 'next/link';
import { buttonClasses } from '@/lib/button';
import { GUEST_WORDS } from '@/lib/guest';

/**
 * In place of a control a guest can't use until they give an email (#1264,
 * #1265, #1273, #1274): why, and Save my page, which opens the email step.
 * Drawn only for guests (`isGuest`, src/lib/guest.ts); the server refuses
 * the action on its own. With no page yet, `href` is null and the line
 * stands alone.
 */
export function GuestFirst({
  words,
  href,
}: {
  words: string;
  href: string | null;
}) {
  return (
    <div data-guest-first className="flex flex-col items-start gap-3">
      <p className="m-0">{words}</p>
      {href ? (
        <Link href={href} className={buttonClasses('outline')}>
          {GUEST_WORDS.save}
        </Link>
      ) : null}
    </div>
  );
}
