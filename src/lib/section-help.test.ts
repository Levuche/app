// Each offered section links to its help page on levuche.com (#470). Run
// with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';

const { OFFERED_BLOCKS } = await import('./blocks.ts');
const { GALLERY_PAGES, sectionHelpHref } = await import('./section-help.ts');

test('every section the editor offers has a page in the gallery', () => {
  assert.deepEqual(
    OFFERED_BLOCKS.filter((type) => !GALLERY_PAGES.includes(type)),
    [],
    'Add the section to levuche.com’s GALLERY, then to GALLERY_PAGES'
  );
});

test('the link is the section’s gallery page, or none', () => {
  assert.equal(
    sectionHelpHref('https://dev.levuche.com/components', 'contact-form'),
    'https://dev.levuche.com/components/contact-form'
  );
  assert.equal(
    sectionHelpHref('https://levuche.com/components/', 'map-card'),
    'https://levuche.com/components/map-card'
  );
  assert.equal(
    sectionHelpHref('https://levuche.com/components', 'featured-pack'),
    null
  );
});
