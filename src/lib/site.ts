/** The app's identity and addresses, in one place. */

/** The production host of the app. */
export const PRODUCTION_APP_URL = 'https://app.levuche.com';

/** The app's own address, without a trailing slash. */
export const appUrl = (
  process.env.NEXT_PUBLIC_APP_URL?.trim() || PRODUCTION_APP_URL
).replace(/\/+$/, '');

export const site = {
  name: 'Levuche',
  description:
    'Connect your social accounts, build your pages, sell and get paid.',
  /** The marketing website, for links out of the app. */
  websiteUrl: 'https://levuche.com',
  themeColor: '#24257A',
} as const;

/**
 * The public component gallery, where a creator copies a section's link to
 * paste into the editor: levuche.com's for the production app, the dev
 * site's for every other copy (app-dev, previews, tests).
 */
export const galleryUrl =
  appUrl === PRODUCTION_APP_URL
    ? `${site.websiteUrl}/components`
    : 'https://dev.levuche.com/components';

/**
 * The site whose example pages (#171, #172) the app links to and takes
 * pictures from: levuche.com for the production app, the dev site for every
 * other copy, as galleryUrl.
 */
export const examplesOrigin =
  appUrl === PRODUCTION_APP_URL ? site.websiteUrl : 'https://dev.levuche.com';
