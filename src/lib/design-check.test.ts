// The design check (design-check.ts): each finding from the dev trial of
// 19 Dec 2026, and a page with them fixed that passes. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';

const { checkDesign, MIN_RING_TEXT, SUGGESTED_PHOTO } =
  await import('./design-check.ts');
const { readDesign } = await import('./design.ts');

const header = (props: Record<string, unknown>) => ({
  id: 'h1',
  type: 'creator-header',
  props: { name: 'Pratiksha', avatar: 'https://app.example/files/x', ...props },
});
const textBlock = (tag: Record<string, unknown>) => ({
  id: 't1',
  type: 'text-block',
  props: { text: 'I’m a software engineer.', tag },
});
const kinds = (input: Parameters<typeof checkDesign>[0]) =>
  checkDesign(input).map((one) => `${one.severity} ${one.kind}`);

// The page an agent made on its own in the trial.
const naive = {
  design: readDesign({}),
  pages: [
    {
      path: '',
      blocks: [
        header({
          wordRing: 'Tech • AI • Interviews • Experiences • Lifestyle •',
        }),
        textBlock({ text: 'About me', place: 'inside', corner: 'top-end' }),
      ],
    },
  ],
  shareTitle: null,
  pictureWidth: () => 160,
};

test('finds what the trial found on a page an agent made on its own', () => {
  const found = kinds(naive);
  assert.ok(found.includes('medium profile-small'));
  assert.ok(found.includes('medium ring-double-separator'));
  assert.ok(found.some((one) => /^(high|medium) small-text$/.test(one)));
  assert.ok(found.includes('medium badge-over-content'));
  assert.ok(found.includes('low starting-look'));
  assert.ok(found.includes('low no-share-title'));
  // The worst first.
  const order = { high: 0, medium: 1, low: 2 } as const;
  const severities = checkDesign(naive).map((one) => order[one.severity]);
  assert.deepEqual(
    severities,
    [...severities].sort((a, b) => a - b)
  );
  // Every finding says where and how to fix it.
  for (const one of checkDesign(naive)) {
    assert.ok(one.what.length > 10);
    assert.match(one.fix, /[a-z]+_[a-z]+/);
  }
  const ring = checkDesign(naive).find((one) => one.kind === 'small-text');
  assert.equal(ring?.section_id, 'h1');
  assert.equal(ring?.path, '');
});

test('the same page fixed as the trial fixed it has no high or medium finding', () => {
  const fixed = {
    ...naive,
    design: readDesign({ look: 'clean' }),
    pages: [
      {
        path: '',
        blocks: [
          header({
            avatarSize: SUGGESTED_PHOTO,
            wordRing: 'Tech • AI • Interviews • Experiences • Lifestyle',
          }),
          textBlock({ text: 'About me', place: 'above' }),
        ],
      },
    ],
    shareTitle: 'Pratiksha',
    pictureWidth: () => 400,
  };
  assert.deepEqual(kinds(fixed), []);
});

test('ring words: few words on a small photo are fine, many shrink below the floor', () => {
  const at = (avatarSize: number, wordRing: string) =>
    checkDesign({
      ...naive,
      pages: [{ path: '', blocks: [header({ avatarSize, wordRing })] }],
    }).find((one) => one.kind === 'small-text');
  assert.equal(at(136, 'Coding • Backend • AI • Hindi'), undefined);
  const small = at(76, 'Tech • AI • Interviews • Experiences • Lifestyle');
  assert.ok(small);
  assert.match(small.what, /px/);
  assert.ok(MIN_RING_TEXT >= 10);
  // No ring, no ring findings.
  assert.deepEqual(
    checkDesign({
      ...naive,
      pages: [{ path: '', blocks: [header({ avatarSize: 136 })] }],
    })
      .map((one) => one.kind)
      .filter((kind) => /ring|small-text/.test(kind)),
    []
  );
});

test('a soft photo file is low, and unknown sizes say nothing', () => {
  const page = { path: '', blocks: [header({ avatarSize: 136 })] };
  const soft = checkDesign({
    ...naive,
    pages: [page],
    pictureWidth: () => 160,
  });
  assert.ok(
    soft.some((one) => one.kind === 'picture-small' && one.severity === 'low')
  );
  const unknown = checkDesign({
    ...naive,
    pages: [page],
    pictureWidth: () => null,
  });
  assert.equal(
    unknown.some((one) => one.kind === 'picture-small'),
    false
  );
});

test('a badge above or across the edge is fine; only one pinned inside is flagged', () => {
  for (const place of ['above', 'edge', undefined])
    assert.equal(
      checkDesign({
        ...naive,
        pages: [{ path: '', blocks: [textBlock({ text: 'New', place })] }],
      }).some((one) => one.kind === 'badge-over-content'),
      false,
      String(place)
    );
  // A badge with no words draws nothing.
  assert.equal(
    checkDesign({
      ...naive,
      pages: [
        { path: '', blocks: [textBlock({ text: ' ', place: 'inside' })] },
      ],
    }).some((one) => one.kind === 'badge-over-content'),
    false
  );
});

test('colours that don’t read are high: card words and button words', () => {
  const found = checkDesign({
    ...naive,
    design: readDesign({
      look: 'clean',
      sectionDefaults: {
        surface: { fill: 'solid', color: '#222222' },
        buttonStyle: { fill: '#f5f5f5', ink: '#ffffff' },
      },
    }),
    pages: [],
    shareTitle: 'x',
  });
  const contrast = found.filter((one) => one.kind === 'low-contrast');
  assert.ok(contrast.length >= 2, JSON.stringify(found));
  assert.ok(contrast.every((one) => one.severity === 'high'));
  assert.ok(contrast.some((one) => /cards/.test(one.what)));
  assert.ok(contrast.some((one) => /Button/.test(one.what)));
});
