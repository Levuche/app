// B1: a membership card with its period cleared shows no "/ month", so a
// one-time price reads right. Since ui #228 a card that never set a period
// shows none either; one with its own period draws it. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';

const { MembershipCard } = await import('@levuche/ui');
const { createElement } = await import('react');
const { renderToStaticMarkup } = await import('react-dom/server');
const { blockPanel, keepsEmpty, readyProps, settingsProblems, unsetShows } =
  await import('./blocks.ts');

const CARD = {
  title: 'Every guide',
  price: '$49',
  perks: ['All 13 guides'],
  href: 'https://example.com/join',
};

/** A membership card as the page draws it, from what's saved, as HTML. */
function drawn(props: Record<string, unknown>) {
  const ready = readyProps('membership-card', props);
  assert.deepEqual(ready.missing, []);
  return renderToStaticMarkup(
    createElement(MembershipCard as never, ready.props)
  );
}

/** The words on the card, without tags. */
const words = (html: string) =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

test('a card that never set a period shows none (ui #228)', () => {
  const html = drawn(CARD);
  assert.match(words(html), /\$49/);
  assert.doesNotMatch(words(html), /month/);
  // Drawn as the ui draws it, tag for tag.
  assert.equal(html, renderToStaticMarkup(createElement(MembershipCard, CARD)));
});

test('a card with its own period shows it, as before', () => {
  const html = drawn({ ...CARD, period: 'year' });
  assert.match(words(html), /\$49 \/ year/);
  assert.equal(
    html,
    renderToStaticMarkup(
      createElement(MembershipCard, { ...CARD, period: 'year' })
    )
  );
});

test('a cleared period shows no period at all', () => {
  for (const period of ['', '   ']) {
    const text = words(drawn({ ...CARD, period }));
    assert.match(text, /\$49/);
    assert.doesNotMatch(text, /\//, JSON.stringify(period));
    assert.doesNotMatch(text, /month/, JSON.stringify(period));
  }
});

test('a cleared period stays one-time with an old price beside it', () => {
  const text = words(drawn({ ...CARD, was: '$181', period: '' }));
  assert.match(text, /\$181/);
  assert.doesNotMatch(text, /month/);
});

test('an agent may send an empty period, and other text settings stay strict', () => {
  assert.deepEqual(settingsProblems('membership-card', { period: '' }), []);
  assert.equal(
    settingsProblems('membership-card', { title: '' }).length,
    1,
    'an empty tier name is still refused'
  );
});

test('the editor box starts empty, and an empty period is kept', () => {
  const field = blockPanel('membership-card')!.settings.find(
    (one) => one.name === 'period'
  );
  assert.ok(field);
  // Left out, the card shows no period, so the box claims none (ui #228).
  assert.equal(unsetShows(field), undefined);
  assert.equal(keepsEmpty(field), true);
  assert.match(field.help ?? '', /one-time price/);
  assert.match(field.help ?? '', /month/);
  // No other setting of the card fills itself this way.
  const others = blockPanel('membership-card')!.settings.filter(
    (one) => one.name !== 'period'
  );
  assert.deepEqual(others.map(unsetShows).filter(Boolean), []);
});
