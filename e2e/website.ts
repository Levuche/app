/**
 * The marketing website the app under test links to (#292). Every build the
 * end-to-end tests run is a copy of the app other than production (e2e.env's
 * localhost, a preview's app-dev), so it links to the dev website, as
 * `websiteUrl` in src/lib/site.ts says. Production's levuche.com links are
 * covered by src/lib/site.test.ts and sites/src/serve.test.ts.
 */
export const WEBSITE = 'https://dev.levuche.com';
