// A section's own words, typed in place on the preview (ui's `words`
// settings, as a contact form's button), are kept on save and on the page,
// though the panel never shows them. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';

const { blockPanel, readyProps, savedProps } = await import('./blocks.ts');

const words = { labels: { button: 'Send my enquiry', email: 'Your email' } };

test('a contact form keeps its button words when saved', () => {
  const saved = savedProps('contact-form', {
    title: 'Start a project',
    ...words,
  });
  assert.deepEqual(saved?.labels, words.labels);
  assert.equal(saved?.title, 'Start a project');
});

test('a contact form draws its saved button words', () => {
  const { props } = readyProps('contact-form', words);
  assert.deepEqual(props.labels, words.labels);
});

test('words that are not all text are left out', () => {
  const { props } = readyProps('contact-form', { labels: { button: 3 } });
  assert.equal(props.labels, undefined);
});

test('the panel lists typed words apart from its own fields', () => {
  const panel = blockPanel('contact-form');
  assert.ok(panel);
  assert.ok(panel.typed.some((field) => field.name === 'labels'));
  assert.ok(!panel.settings.some((field) => field.type === 'words'));
});
