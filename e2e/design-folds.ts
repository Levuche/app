/**
 * The editor's Design tab folds into groups, and a device keeps the ones a
 * creator opened (#706, src/lib/design-folds.ts). The tests of the settings
 * inside aren't about the fold, so every test starts as a creator who has
 * opened every group (playwright.config.ts hands this to the desktop, phone
 * and tablet browsers; not to the buy and deployed ones, and it says why).
 * The fold itself, as a creator
 * first finds it, has its own test in editor.spec.ts, which starts without
 * this. src/lib/design-folds.test.ts checks the key and the names below are
 * the app's own.
 */
export const DESIGN_FOLDS_KEY = 'levuche.designFolds';

export const DESIGN_FOLDS_OPEN = JSON.stringify({
  look: true,
  colours: true,
  background: true,
  fonts: true,
  movement: true,
  layout: true,
  'every-section': true,
  'custom-style': true,
});

/** A browser that keeps every Design group open on the app's address. */
export const designGroupsOpen = (origin: string) => ({
  cookies: [],
  origins: [
    {
      origin,
      localStorage: [{ name: DESIGN_FOLDS_KEY, value: DESIGN_FOLDS_OPEN }],
    },
  ],
});
