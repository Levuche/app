// "Ideas for your page" on the overview (#172): the cards are drawn with the
// screen, the examples themselves only when one is opened (e2e/editor.spec.ts
// opens and applies them). Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../../../../test/load-app.ts';

const { createElement } = await import('react');
const { renderToStaticMarkup } = await import('react-dom/server');
const { EXAMPLES } = await import('@levuche/ui');
const { ExampleIdeas } = await import('./example-ideas.tsx');

const element = (workspaceId: string) =>
  ExampleIdeas({ workspaceId, sections: 3 });

test('three ideas, the same for a page every time, each an example there is', () => {
  const { ideas } = element('w1').props as {
    ideas: { category: string; slug: string; name: string }[];
  };
  assert.equal(ideas.length, 3);
  assert.deepEqual(element('w1').props.ideas, ideas);
  for (const idea of ideas) {
    const example = EXAMPLES.find(
      (one) => one.category === idea.category && one.slug === idea.slug
    );
    assert.equal(example?.name, idea.name);
    // Only what the card shows goes to the browser, never the sections.
    assert.deepEqual(Object.keys(idea).sort(), [
      'category',
      'name',
      'slug',
      'tagline',
    ]);
  }
});

test('the cards are drawn with the page, each opening the sheet', () => {
  const html = renderToStaticMarkup(createElement('main', null, element('w2')));
  assert.equal(html.match(/aria-haspopup="dialog"/g)?.length, 3);
  assert.match(html, /data-sheet="example-idea"/);
  assert.doesNotMatch(html, /Loading the example/);
});
