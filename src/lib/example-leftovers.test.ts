// What a page still shows of the example it began as (#583): the Publish
// screen's note and the agents' example_content. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';
import type { SiteSnapshot } from './db.ts';

const { EXAMPLES } = await import('@levuche/ui');
const { blockLeftovers, exampleLeftovers, pageSample } =
  await import('./example-leftovers.ts');
const { leftoverSections, leftoverWords, SAMPLE_PICTURES } =
  await import('./sample-content.ts');
const { SAMPLE_PICTURES_ORIGIN, exampleCopy } =
  await import('./example-start.ts');
const { starterBlocks } = await import('./starter.ts');
const { publishProblems } = await import('./publish.ts');

const page = (
  blocks: { type: string; props: Record<string, unknown> }[]
): SiteSnapshot => ({
  theme: {},
  pages: [
    {
      id: 'page-1',
      path: '',
      title: 'Home',
      frame: 'column',
      hidden: false,
      layouts: {},
      blocks: blocks.map((block, at) => ({ id: `block-${at}`, ...block })),
    },
  ],
});

test('a page copied from any example says which sections still show it', () => {
  for (const example of EXAMPLES) {
    const copy = exampleCopy(example, 'Sam’s studio');
    const found = exampleLeftovers(page(copy));
    assert.ok(
      found.length > 0,
      `${example.category}/${example.slug} leaves nothing to change`
    );
    // Every section with a link to example.com or a picture from
    // levuche.com's /examples/ is named, with what it holds.
    copy.forEach((block, at) => {
      const saved = JSON.stringify(block.props);
      const named = found.find((one) => one.blockId === `block-${at}`);
      if (saved.includes('//example.com'))
        assert.ok(named?.what.includes('links'), `${block.type}: ${saved}`);
      if (saved.includes(`${SAMPLE_PICTURES_ORIGIN}/examples/`))
        assert.ok(named?.what.includes('pictures'), `${block.type}: ${saved}`);
    });
  }
});

test('a page started empty, or with the creator’s own content, has nothing to say', () => {
  assert.deepEqual(exampleLeftovers(page(starterBlocks('Sam’s studio'))), []);
  assert.deepEqual(
    blockLeftovers({
      name: 'Sam’s studio',
      tagline: 'Pots thrown by hand in a shed in Leeds, fired twice a week.',
      links: [
        { label: 'Join the newsletter', href: 'https://sam.studio/news' },
        { label: 'Instagram', href: 'https://www.instagram.com/samsstudio' },
        { label: 'Email', href: 'mailto:sam@sam.studio' },
        { label: 'My example page', href: 'https://sam.studio/example' },
        { label: 'WhatsApp', href: 'https://wa.me/441134960000' },
      ],
      image: { src: 'https://levuche.com/files/pot.jpg', alt: 'A blue pot' },
      video: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    }),
    []
  );
  // Not text at all.
  assert.deepEqual(blockLeftovers(null), []);
  assert.deepEqual(blockLeftovers({ count: 3, on: true, list: [] }), []);
});

test('each kind is told apart: words, links and pictures', () => {
  const [example] = EXAMPLES;
  const sentence = exampleCopy(example)
    .flatMap((block) => Object.values(block.props))
    .find(
      (value): value is string =>
        typeof value === 'string' && value.length >= 40 && value.includes(' ')
    );
  assert.ok(sentence);
  assert.deepEqual(blockLeftovers({ text: sentence }), ['words']);
  // Changed by a word, they're the creator's own.
  assert.deepEqual(blockLeftovers({ text: `${sentence} Truly.` }), []);
  for (const href of [
    'https://example.com',
    'https://example.com/shop/print',
    'https://www.example.com/',
    'http://shop.example.com/a?b=1',
    'mailto:hello@example.com',
    'hello@example.com',
    'https://www.instagram.com/example',
    'https://www.youtube.com/@example',
    'https://soundcloud.com/example',
    'https://wa.me/12025550143?text=Hi',
    '+1 202 555 0143',
    'example',
  ])
    assert.deepEqual(blockLeftovers({ links: [{ href }] }), ['links'], href);
  // A name that only looks like it isn't one.
  for (const href of [
    'https://myexample.com',
    'https://example.community/',
    'https://www.instagram.com/example_studio',
    'mailto:hello@example.computer',
    'An example of my work',
  ])
    assert.deepEqual(blockLeftovers({ links: [{ href }] }), [], href);
  assert.deepEqual(
    blockLeftovers({
      src: `${SAMPLE_PICTURES_ORIGIN}/examples/food-1.jpg`,
    }),
    ['pictures']
  );
  assert.deepEqual(
    blockLeftovers({
      detail: sentence,
      cards: [
        {
          href: 'https://example.com/a',
          image: { src: `${SAMPLE_PICTURES_ORIGIN}/examples/food-1.jpg` },
        },
      ],
    }),
    ['words', 'links', 'pictures']
  );
});

test('an example’s map keeps its made-up address until it’s changed', () => {
  // The shortest one: too short to count as a sentence anywhere else.
  const address = EXAMPLES.flatMap((example) => exampleCopy(example))
    .filter((block) => block.type === 'map-card')
    .map((block) => block.props.address)
    .find(
      (value): value is string => typeof value === 'string' && value.length < 25
    );
  assert.ok(address);
  assert.deepEqual(blockLeftovers({ address }), ['words']);
  assert.deepEqual(blockLeftovers({ address: '3 Mill Lane\nLeeds' }), []);
});

test('the note names each section once, in page order, and never blocks a publish', () => {
  const [example] = EXAMPLES;
  const copy = exampleCopy(example, 'Sam’s studio');
  const draft = page(copy);
  const found = exampleLeftovers(draft);
  assert.deepEqual(
    found.map((one) => one.blockId),
    [...new Set(found.map((one) => one.blockId))]
  );
  assert.deepEqual(
    found.map((one) => Number(one.blockId.replace('block-', ''))),
    found
      .map((one) => Number(one.blockId.replace('block-', '')))
      .sort((a, b) => a - b)
  );
  for (const one of found) assert.ok(one.label && !one.label.includes('-'));
  // The copy is ready to publish as it is: a reminder isn't a fix.
  assert.deepEqual(publishProblems(draft), []);
});

test('the editor makes the same list from the few sentences and links it’s given', () => {
  // It never loads the examples: the server hands it what's on its page.
  assert.equal(SAMPLE_PICTURES, `${SAMPLE_PICTURES_ORIGIN}/examples/`);
  for (const example of EXAMPLES.slice(0, 40)) {
    const draft = page(exampleCopy(example, 'Sam’s studio'));
    const [{ blocks }] = draft.pages;
    const sample = pageSample(blocks);
    const known = {
      words: new Set(sample.words),
      links: new Set(sample.links),
    };
    assert.deepEqual(leftoverSections(blocks, known), exampleLeftovers(draft));
    // As sections are changed or removed, theirs go and the rest stay.
    const [first, ...rest] = exampleLeftovers(draft);
    const changed = blocks.map((block) =>
      block.id === first.blockId
        ? { ...block, props: { title: 'All my own words, typed just now.' } }
        : block
    );
    assert.deepEqual(leftoverSections(changed, known), rest);
  }
  // A page of the creator's own has nothing to hand over.
  assert.deepEqual(pageSample(starterBlocks('Sam’s studio')), {
    words: [],
    links: [],
  });
});

test('what a section holds reads as a phrase', () => {
  assert.equal(leftoverWords(['words']), 'made-up words');
  assert.equal(
    leftoverWords(['words', 'pictures']),
    'made-up words and sample pictures'
  );
  assert.equal(
    leftoverWords(['words', 'links', 'pictures']),
    'made-up words, sample links and sample pictures'
  );
  assert.equal(leftoverWords([]), '');
});
