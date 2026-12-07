import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sectionHint } from './arrange-hint.ts';

test('a social card is told by its platform and handle', () => {
  assert.deepEqual(
    sectionHint({ platform: 'youtube', handle: '@desiorigins', name: 'Desi' }),
    { holds: 'YouTube · @desiorigins' }
  );
  assert.deepEqual(sectionHint({ platform: 'instagram' }), {
    holds: 'Instagram',
  });
});

test('a picture shows itself and says its alt text', () => {
  assert.deepEqual(
    sectionHint({ src: 'https://cdn.example/a.jpg', alt: 'A glass of chai' }),
    { holds: 'A glass of chai', picture: 'https://cdn.example/a.jpg' }
  );
  assert.deepEqual(sectionHint({ src: '/files/a.jpg' }), {
    picture: '/files/a.jpg',
  });
});

test('a title wins over later words, and text gives its first line plain', () => {
  assert.equal(
    sectionHint({ title: 'Shop', caption: 'Open daily' }).holds,
    'Shop'
  );
  assert.equal(
    sectionHint({ text: '\n**120 videos**\nOne every week.' }).holds,
    '120 videos'
  );
  assert.equal(
    sectionHint({ text: '- First thing\n- Second' }).holds,
    'First thing'
  );
});

test('long words are cut to a line with an ellipsis', () => {
  const holds = sectionHint({ title: 'a'.repeat(80) }).holds ?? '';
  assert.equal(holds.length, 40);
  assert.ok(holds.endsWith('…'));
});

test('a list is told by its first item', () => {
  assert.deepEqual(
    sectionHint({
      links: [
        { label: 'My shop', href: 'https://shop.example', image: '/s.png' },
        { label: 'Blog' },
      ],
    }),
    { holds: 'My shop', picture: '/s.png' }
  );
});

test('addresses that can’t be drawn, and anything that isn’t settings, give nothing', () => {
  assert.deepEqual(sectionHint({ src: 'javascript:alert(1)' }), {});
  assert.deepEqual(sectionHint({ src: '//evil.example/a.jpg' }), {});
  assert.deepEqual(sectionHint({ src: 'http://plain.example/a.jpg' }), {});
  assert.deepEqual(sectionHint({ title: '   ', image: 42 }), {});
  assert.deepEqual(sectionHint(null), {});
  assert.deepEqual(sectionHint('x'), {});
  assert.deepEqual(sectionHint([{ title: 'x' }]), {});
});
