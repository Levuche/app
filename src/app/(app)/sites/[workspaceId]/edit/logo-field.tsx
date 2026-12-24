'use client';

import { initials, SiteSettingButton } from '@/components/site-switcher';

/**
 * The page's logo, first on the Design tab (#702, #865): the site's picture
 * in Buildbase, changed in its own settings screen, so nothing of it is in
 * the draft. Without one the page shows the first letters of its name, as
 * the square here does.
 */
export function LogoField({
  name,
  logo,
  readOnly,
}: {
  name: string;
  logo?: string;
  readOnly: boolean;
}) {
  return (
    <section
      aria-labelledby="design-logo"
      data-design-logo
      className="flex flex-col gap-2"
    >
      <h3 id="design-logo" className="text-app-body m-0 font-semibold">
        Logo
      </h3>
      <div className="flex flex-wrap items-center gap-3">
        {logo ? (
          // eslint-disable-next-line @next/next/no-img-element -- the site's own picture, shown small
          <img
            src={logo}
            alt="Your logo"
            className="border-lv-line rounded-app-md size-12 border object-cover"
          />
        ) : (
          <span
            aria-hidden
            className="bg-lv-surface-2 border-lv-line rounded-app-md text-app-heading flex size-12 items-center justify-center border font-semibold"
          >
            {initials(name)}
          </span>
        )}
        <p className="text-lv-text-2 text-app-small m-0 min-w-0 flex-1 basis-48">
          {logo
            ? 'Your page’s picture, shown in its header and when it’s shared. A new one shows on your live page at once.'
            : 'No logo yet. Your page shows the first letters of its name.'}
        </p>
        {!readOnly ? (
          <SiteSettingButton tab="general">
            {logo ? 'Change logo' : 'Add a logo'}
          </SiteSettingButton>
        ) : null}
      </div>
    </section>
  );
}
