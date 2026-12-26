/** The app's identity and addresses, in one place. */

/** The production host of the app. */
export const PRODUCTION_APP_URL = 'https://app.levuche.com';

/** The app's own address, without a trailing slash. */
export const appUrl = (
  process.env.NEXT_PUBLIC_APP_URL?.trim() || PRODUCTION_APP_URL
).replace(/\/+$/, '');

/** The production marketing website. */
export const PRODUCTION_WEBSITE_URL = 'https://levuche.com';
/** The dev marketing website, with dev's legal pages, gallery and examples. */
export const DEV_WEBSITE_URL = 'https://dev.levuche.com';

/**
 * The marketing website that goes with this copy of the app: levuche.com for
 * the production app, the dev site for every other copy (app-dev, previews,
 * tests), so each environment's links (privacy, terms, the gallery, the
 * examples) stay on its own domain (#292).
 */
export const websiteUrl =
  appUrl === PRODUCTION_APP_URL ? PRODUCTION_WEBSITE_URL : DEV_WEBSITE_URL;

/**
 * Levuche's own Terms and Privacy policy on this environment's website,
 * linked where an account is made: the sign-in screen and a guest's email
 * step (#661).
 */
export const termsUrl = `${websiteUrl}/terms`;
export const privacyUrl = `${websiteUrl}/privacy`;

/**
 * The public status page (Better Stack): is the app, levuche.com or the
 * creator pages up right now. One page for every environment, and the only
 * place its address is written (the account menu and the Help page read
 * it).
 *
 * It must be the page's own address at Better Stack, which doesn't go
 * through our DNS, so it can still be read when levuche.com's DNS fails
 * (#1537). TODO(#1537): status.levuche.com is a CNAME in our own DNS; put
 * the status page's own Better Stack address here once the owner gives it
 * (docs/DEPLOY.md, "Uptime and the status page"), and the same in the
 * website's `statusUrl`.
 */
export const STATUS_URL = 'https://status.levuche.com';

export const site = {
  name: 'Levuche',
  description: 'Build your page in your own brand and share it with one link.',
  /** The marketing website, for links out of the app (websiteUrl). */
  websiteUrl,
  themeColor: '#24257A',
} as const;

/**
 * A link written for levuche.com (in a help guide, say), moved to this
 * environment's website; any other link stays as it is.
 */
export function onOurWebsite(href: string): string {
  if (
    href !== PRODUCTION_WEBSITE_URL &&
    !href.startsWith(`${PRODUCTION_WEBSITE_URL}/`)
  )
    return href;
  return `${websiteUrl}${href.slice(PRODUCTION_WEBSITE_URL.length)}`;
}

/**
 * The public component gallery, where a creator copies a section's link to
 * paste into the editor, on this environment's website.
 */
export const galleryUrl = `${websiteUrl}/components`;

/**
 * The site whose example pages (#171, #172) the app links to: this
 * environment's website, as galleryUrl.
 */
export const examplesOrigin = websiteUrl;

/**
 * Where an example drawing takes its pictures from: levuche.com in every
 * environment, because dev.levuche.com is behind team sign-in and answers a
 * picture with a redirect (#1507). The end-to-end tests serve them
 * themselves instead (NEXT_PUBLIC_EXAMPLE_PICTURES_ORIGIN in e2e/e2e.env).
 */
export const examplePicturesOrigin =
  process.env.NEXT_PUBLIC_EXAMPLE_PICTURES_ORIGIN || PRODUCTION_WEBSITE_URL;
