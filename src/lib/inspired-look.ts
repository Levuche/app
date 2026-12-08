import { readDesign, type PageDesign } from './design.ts';

/*
 * The look a page from another page's badge takes (#8). Apart from
 * inspired.ts, which reads nothing from @levuche/ui, so its tests run
 * under plain node.
 */

/** Parts of a design that are the creator's own, not their look. */
const OWN = ['language', 'fonts', 'customCss'] as const;

/**
 * The look a new page takes from another page's saved design: its colours,
 * fonts, cards, corners, buttons, hover, sizes and background. What is that
 * creator's own stays behind: the page's language, fonts they uploaded,
 * their own CSS, and any photo of theirs in the background.
 */
export function inspiredLook(theme: unknown): PageDesign {
  const design: PageDesign = { ...readDesign(theme) };
  for (const key of OWN) delete design[key];
  const background = design.background;
  if (background?.type === 'image') delete design.background;
  else if (background?.type === 'layers') {
    const layers = background.layers.filter((layer) => layer.type !== 'image');
    if (layers.length) design.background = { ...background, layers };
    else delete design.background;
  }
  return design;
}
