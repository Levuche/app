// A live page's outline: the profile's name is its one h1 and every
// section's title is an h2 under it (#287). Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';

const ui = await import('@levuche/ui');
const { createElement } = await import('react');
const { renderToStaticMarkup } = await import('react-dom/server');
const { readyProps, sectionHeading } = await import('./blocks.ts');

/** A block as the live page draws it, as HTML. */
function live(type: string, props: Record<string, unknown>) {
  const ready = readyProps(type, props);
  assert.deepEqual(ready.missing, [], type);
  const component = ui[ui.blockInfo(type)!.component as keyof typeof ui];
  return renderToStaticMarkup(
    createElement(component as never, {
      ...ready.props,
      ...sectionHeading(type, false),
    })
  );
}

/** The first value a choice field offers. */
function firstChoice(type: string, name: string) {
  const field = ui.blockInfo(type)?.settings.find((one) => one.name === name);
  assert.ok(field?.type === 'choice', `${type} ${name}`);
  return field.options[0];
}

const levels = (html: string) =>
  [...html.matchAll(/<h([1-6])[\s>]/g)].map((m) => Number(m[1]));

test('a section whose title level the app sets gets h2 on the live page', () => {
  assert.deepEqual(sectionHeading('map-card', false), { headingAs: 'h2' });
  assert.deepEqual(sectionHeading('booking-embed', false), {
    headingAs: 'h2',
  });
});

test('in the editor, and for sections without a title, nothing is set', () => {
  assert.deepEqual(sectionHeading('map-card', true), {});
  assert.deepEqual(sectionHeading('link-list', false), {});
  assert.deepEqual(sectionHeading('not-a-section', false), {});
});

test('a map, a booking and a message card draw their titles as h2', () => {
  const drawn = [
    live('map-card', { place: 'Riverside studio' }),
    live('booking-card', {
      title: 'Portrait session',
      duration: '1 hour',
      price: '$40',
    }),
    live('message-card', {
      channel: firstChoice('message-card', 'channel'),
      to: 'asha@example.com',
      name: 'Asha',
    }),
  ];
  for (const html of drawn) assert.equal(levels(html)[0], 2, html);
  assert.match(drawn[0], /<h2[^>]*>(?:(?!<\/h2>).)*Riverside studio/s);
});
