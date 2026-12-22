import Link from 'next/link';
import { Banner } from '@/components/app-ui/banner';
import { buttonClasses } from '@/lib/button';
import { GUEST_WORDS } from '@/lib/guest';

/**
 * Says a guest is trying Levuche with no email yet (#1109), at the top of
 * every screen in the app shell, so they know the page is kept only by this
 * browser until they add their email at Buy. Shown to guests only (the app
 * shell decides from Buildbase's profile, src/lib/guest.ts); Save my page
 * opens the email step.
 */
export function GuestBanner({ saveHref }: { saveHref: string }) {
  return (
    <Banner
      tone="info"
      title={GUEST_WORDS.banner.title}
      className="m-4 mb-0 md:mx-6"
      action={
        <Link
          href={saveHref}
          data-guest-save
          className={buttonClasses('secondary', undefined, 'sm')}
        >
          {GUEST_WORDS.save}
        </Link>
      }
    >
      <span data-guest-banner>{GUEST_WORDS.banner.body}</span>
    </Banner>
  );
}
