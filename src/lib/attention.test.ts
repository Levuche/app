import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../test/load-ui.ts';

const {
  attentionMovedWords,
  attentionPicked,
  attentionTakenFrom,
  hasAttention,
  withoutAttention,
} = await import('./attention.ts');

const shine = { attention: { effect: 'shine', plays: 2 } };
const wiggle = { attention: { effect: 'wiggle' } };

test('only a shine or a wiggle counts as catching the eye (#785)', () => {
  assert.equal(hasAttention(shine), true);
  assert.equal(hasAttention(wiggle), true);
  assert.equal(hasAttention({}), false);
  assert.equal(hasAttention({ attention: { effect: 'none' } }), false);
  assert.equal(hasAttention({ attention: { effect: 'spin' } }), false);
});

test('a second section taking the effect takes it off the first (#785)', () => {
  const page = [
    { id: 'a', props: { ...shine } },
    { id: 'b', props: {} },
    { id: 'c', props: { ...wiggle } },
  ];
  assert.deepEqual(
    attentionTakenFrom(page, 'c').map((one) => one.id),
    ['a']
  );
  assert.deepEqual(
    attentionTakenFrom(page, 'a').map((one) => one.id),
    ['c']
  );
  // A section without one, or one not on the page, moves nothing.
  assert.deepEqual(attentionTakenFrom(page, 'b'), []);
  assert.deepEqual(attentionTakenFrom(page, 'gone'), []);
  // Taking it off leaves the section's other settings as they were.
  assert.deepEqual(withoutAttention({ ...shine, title: 'Hi' }), {
    title: 'Hi',
  });
});

test('only a newly picked effect moves it, in plain words (#785)', () => {
  assert.equal(attentionPicked({}, shine), true);
  assert.equal(attentionPicked(shine, wiggle), true);
  assert.equal(attentionPicked(shine, { ...shine, title: 'Hi' }), false);
  assert.equal(attentionPicked(shine, {}), false);
  assert.match(attentionMovedWords(1), /one section per page/);
  assert.match(attentionMovedWords(2), /the 2 sections/);
});

test('a section that never set it draws as before; one set to shine is marked (#785)', async () => {
  const { lookProps } = await import('@levuche/ui');
  const plain = lookProps('link-card', {}) as Record<string, unknown>;
  assert.equal('data-attention' in plain, false);
  const marked = lookProps('link-card', {
    attention: { effect: 'shine', plays: 3 },
  }) as Record<string, unknown>;
  assert.equal(marked['data-attention'], 'shine');
});
