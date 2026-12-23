import Link from 'next/link';
import { Banner } from '@/components/app-ui/banner';
import { buttonClasses } from '@/lib/button';
import { GUEST_WORDS } from '@/lib/guest';

/**
 * Says a guest is trying Levuche with no email yet (#1109), at the top of
 * every screen in the app shell, so they know the page is kept only by this
 * browser until they add their email at Buy. Shown to guests only (the app
 * shell decides from Buildbase's profile, src/lib/guest.ts); Save my page
 * opens the email step of the page that's open, or of their newest page
 * elsewhere (#1261). With no page yet there is nothing to save, so it says
 * to make one and has no button.
 */
export function GuestBanner({ saveHref }: { saveHref: string | null }) {
  return (
    <Banner
      tone="info"
      title={GUEST_WORDS.banner.title}
      className="m-4 mb-0 md:mx-6"
      action={
        saveHref ? (
          <Link
            href={saveHref}
            data-guest-save
            className={buttonClasses('secondary', undefined, 'sm')}
          >
            {GUEST_WORDS.save}
          </Link>
        ) : null
      }
    >
      <span data-guest-banner>
        {saveHref ? GUEST_WORDS.banner.body : GUEST_WORDS.noPage}
      </span>
    </Banner>
  );
}
