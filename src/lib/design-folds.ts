/**
 * The editor's Design tab in folded groups (#706): each group is a row with
 * its name and a line on what's in it, which opens its settings under it.
 * Only Look starts open, so the tab reads as a short list first. The groups
 * a creator opened stay open on that device the next time (and the ones
 * they closed, closed). The Brand screen draws the same panel as cards and
 * folds nothing.
 */
export const DESIGN_FOLDS = [
  {
    name: 'look',
    title: 'Look',
    about: 'A ready-made look, and light or dark',
  },
  {
    name: 'colours',
    title: 'Colours',
    about: 'Your buttons, links, page and headings',
  },
  {
    name: 'background',
    title: 'Background',
    about: 'What’s drawn behind your sections',
  },
  {
    name: 'fonts',
    title: 'Fonts and text size',
    about: 'For your headings, the rest of your words, and text styles',
  },
  {
    name: 'movement',
    title: 'Movement',
    about: 'How sections appear and what the pointer does',
  },
  {
    name: 'layout',
    title: 'Layout',
    about: 'Where your profile sits, rows, arranging and sizes',
  },
  {
    name: 'every-section',
    title: 'Every section',
    about: 'One shadow, card, button and badge look',
  },
  { name: 'custom-style', title: 'Custom style', about: 'Your own CSS' },
] as const;

export type DesignFold = (typeof DESIGN_FOLDS)[number]['name'];
export type DesignFolds = Partial<Record<DesignFold, boolean>>;

/** Where the device keeps which groups are open. */
export const DESIGN_FOLDS_KEY = 'levuche.designFolds';

const NAMES = new Set<string>(DESIGN_FOLDS.map((fold) => fold.name));

/** What the device kept, read with care: anything else is left out. */
export function readDesignFolds(kept: string | null | undefined): DesignFolds {
  if (!kept) return {};
  let read: unknown;
  try {
    read = JSON.parse(kept);
  } catch {
    return {};
  }
  if (typeof read !== 'object' || read === null || Array.isArray(read))
    return {};
  const folds: DesignFolds = {};
  for (const [name, open] of Object.entries(read))
    if (NAMES.has(name) && typeof open === 'boolean')
      folds[name as DesignFold] = open;
  return folds;
}

/**
 * Whether a group shows its settings: as the creator left it, and until
 * they touch it, Look open and the rest folded. A group with something to
 * say (a warning on one of its settings) starts open too, so a fold never
 * hides it.
 */
export function designFoldOpen(
  folds: DesignFolds,
  name: DesignFold,
  speaks = false
): boolean {
  return folds[name] ?? (name === 'look' || speaks);
}

/** The kept groups with one opened or closed, as the device keeps them. */
export function withDesignFold(
  folds: DesignFolds,
  name: DesignFold,
  open: boolean
): string {
  return JSON.stringify({ ...folds, [name]: open });
}

/** Every group open, as a creator who opened them all has it kept. */
export const DESIGN_FOLDS_ALL_OPEN = JSON.stringify(
  Object.fromEntries(DESIGN_FOLDS.map((fold) => [fold.name, true]))
);
