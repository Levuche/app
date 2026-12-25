// The Profile as a live page draws it, with no script: a screen reader says
// whose photo it is (ui#501), and a word ring typed with a separator at its
// end shows one, not two (ui#502). Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';

const ui = await import('@levuche/ui');
const { createElement } = await import('react');
const { renderToStaticMarkup } = await import('react-dom/server');
const { readyProps } = await import('./blocks.ts');

/** A Profile section drawn from its saved settings. */
const drawn = (saved: Record<string, unknown>) =>
  renderToStaticMarkup(
    createElement(
      ui.CreatorHeader,
      readyProps('creator-header', saved).props as never
    )
  );

test('the photo at the top of a page is described by the creator’s name', () => {
  const photo = /<img[^>]*data-avatar=""[^>]*>/.exec(
    drawn({ name: 'Asha Rao', avatar: 'https://example.com/asha.webp' })
  )?.[0];
  assert.ok(photo, 'the photo is drawn');
  assert.match(photo, / alt="Asha Rao"/);
  // Initials repeat the name beside them, so screen readers skip them.
  assert.match(
    drawn({ name: 'Asha Rao' }),
    /<span[^>]*data-avatar=""[^>]*aria-hidden="true"/
  );
});

test('a word ring shows one separator where its words meet', () => {
  const ring = /<textPath[^>]*>([^<]*)</.exec(
    drawn({ name: 'Asha Rao', wordRing: 'Tax • Raises • Roth •' })
  )?.[1];
  assert.ok(ring, 'the ring is drawn');
  assert.match(ring, /^Tax • Raises • Roth •/);
  assert.doesNotMatch(`${ring}${ring}`, /•\s*•/);
});
