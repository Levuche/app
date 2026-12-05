// Prices on any card (C5): link, featured and text cards offer a "Price" in
// the editor's panel (a price, an old price struck through with the saving
// worked out, a period for a price that repeats, words after it and a
// size), an AI agent can set it and is told plainly when a part won't fit,
// and with no period the price is paid once, with nothing filled in. A card
// without a price draws as it always has. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';

const { LinkCard, TextBlock } = await import('@levuche/ui');
const { createElement } = await import('react');
const { renderToStaticMarkup } = await import('react-dom/server');
const { blockPanel, readyProps, savedProps, settingsProblems } =
  await import('./blocks.ts');
const { sectionSettingsSchema } = await import('./agent/draft-tools.ts');

// The action card takes it too, once Add a section offers it.
const CARDS = ['link-card', 'featured-link', 'text-block'];

const BUNDLE = { value: '$49', was: '$181', note: 'bundle' };

const LINK = { href: 'https://example.com/guides', title: 'All 13 guides' };

/** A link card as the page draws it, from what's saved, as HTML. */
function drawn(props: Record<string, unknown>) {
  const ready = readyProps('link-card', props);
  assert.deepEqual(ready.missing, []);
  return renderToStaticMarkup(createElement(LinkCard as never, ready.props));
}

/** The words on the card, without tags. */
const words = (html: string) =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

test('each card offers a price in its panel', () => {
  for (const type of CARDS) {
    const field = blockPanel(type)?.settings.find((f) => f.name === 'price');
    assert.ok(field, type);
    assert.equal(field.type, 'group');
    const names =
      field.type === 'group' ? (field.fields ?? []).map((f) => f.name) : [];
    assert.deepEqual(
      names,
      ['value', 'was', 'saveLabel', 'period', 'note', 'size'],
      type
    );
  }
  // Sections that already have their own price keep it as plain words.
  for (const type of ['membership-card', 'booking-card'])
    assert.equal(
      blockPanel(type)?.settings.find((f) => f.name === 'price')?.type,
      'text',
      type
    );
});

test('an agent can set a price on each card, and is told its shape', () => {
  for (const type of CARDS) {
    for (const price of [
      BUNDLE,
      { value: '$12', period: 'month' },
      { value: '$84', was: '$120', saveLabel: '{percent}% off', size: 'lg' },
      { value: 'Free', saveLabel: '' },
    ])
      assert.deepEqual(
        settingsProblems(type, { price }),
        [],
        `${type} ${JSON.stringify(price)}`
      );
    const schema = sectionSettingsSchema(type);
    const price = schema.properties?.price;
    assert.equal(price?.type, 'object', type);
    assert.deepEqual(price?.required, ['value'], type);
    assert.ok(!(schema.required ?? []).includes('price'), type);
  }
});

test('an agent is told which part of the price does not fit', () => {
  const said = (price: object) =>
    settingsProblems('link-card', { price }).join(' | ');
  assert.match(said({ value: '$49', size: 'xl' }), /Price.*size/);
  assert.match(said({ value: '$49', note: 'x'.repeat(200) }), /note|Words/);
  assert.ok(settingsProblems('link-card', { price: '$49' }).length > 0);
});

test('a link card without a price draws as before', () => {
  assert.equal(
    drawn(LINK),
    renderToStaticMarkup(createElement(LinkCard, LINK))
  );
  // A price with no amount is no price: nothing half-filled shows.
  assert.equal(drawn({ ...LINK, price: { was: '$181' } }), drawn(LINK));
});

test('the price, old price and worked-out saving show on the page', () => {
  const text = words(drawn({ ...LINK, price: BUNDLE }));
  assert.match(text, /Was \$181 \$49 bundle Save \$132/);
  // Saved and read back as sent.
  assert.deepEqual(savedProps('link-card', { ...LINK, price: BUNDLE })?.price, {
    ...BUNDLE,
  });
});

test('with no period the price is paid once; a period repeats it', () => {
  const once = words(drawn({ ...LINK, price: { value: '$29', period: '' } }));
  assert.match(once, /\$29/);
  assert.doesNotMatch(once, /\//);
  const monthly = words(
    drawn({ ...LINK, price: { value: '$12', period: 'month' } })
  );
  assert.match(monthly, /\$12 \/ month/);
});

test('an empty saving line shows the worked-out saving, as its help says', () => {
  const said = (saveLabel: string) => {
    const ready = readyProps('text-block', {
      text: 'Templates pack.',
      price: { ...BUNDLE, saveLabel },
    });
    return words(
      renderToStaticMarkup(createElement(TextBlock as never, ready.props))
    );
  };
  assert.match(said(''), /\$49 bundle Save \$132/);
  assert.match(said('{percent}% off'), /73% off/);
  assert.match(said('Best value'), /Best value/);
});
