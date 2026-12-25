import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { readGuide } from '../help.ts';
import { CREATOR_SELLING_WORDS } from '../selling-copy.ts';
import { ORDER_HELP, PRODUCT_HELP, SELLING_HELP } from './help-places.ts';
import { SELLING_TABS } from './tabs.ts';

const guide = (slug: string) =>
  readGuide(
    slug,
    readFileSync(
      new URL(`../../../docs/help/${slug}.md`, import.meta.url),
      'utf8'
    )
  );

/** The guide is there, with a heading at the place. */
function placeExists(
  name: string,
  help: { guide: string; place?: string } | undefined
) {
  assert.ok(help, `${name}: a guide`);
  const found = guide(help.guide);
  assert.notEqual(found.title, found.slug, `${name}: ${help.guide} is a guide`);
  if (!help.place) return;
  assert.ok(
    found.blocks.some(
      (block) => block.type === 'heading' && block.id === help.place
    ),
    `${name}: docs/help/${help.guide}.md has no heading with the id "${help.place}"`
  );
}

test('every Selling screen has a Help place that exists (#1040)', () => {
  for (const tab of SELLING_TABS) placeExists(tab, SELLING_HELP[tab]);
});

test('Help in a product or an order opens at a place that exists (#1040)', () => {
  for (const [kind, help] of Object.entries(PRODUCT_HELP))
    placeExists(kind, help);
  placeExists('order', ORDER_HELP);
});

test('the selling guide names no fee number and promises no payout date', () => {
  const { body } = guide('selling');
  // Fee and price numbers live only where the fee rule is read (the
  // shared skill levuche-selling): the guide says "a small fee".
  assert.doesNotMatch(body, /\d\s?%/);
  assert.doesNotMatch(body, /[$€£₹]\s?\d/);
  assert.doesNotMatch(body, /within \d+ (business )?days?/i);
  // Words selling copy never uses.
  for (const banned of [
    /build ?base/i,
    /stripe connect/i,
    /platform fee/i,
    /merchant of record/i,
    /\bbeta\b/i,
  ])
    assert.doesNotMatch(body, banned);
});

test('the download guide links the fees and never gives a number (website#184)', () => {
  const { body, blocks } = guide('selling-downloads');
  assert.ok(JSON.stringify(blocks).includes('https://levuche.com/fees'));
  assert.doesNotMatch(body, /\d\s?%/);
  assert.doesNotMatch(body, /[$€£₹]\s?\d/);
  for (const banned of [
    /build ?base/i,
    /stripe connect/i,
    /platform fee/i,
    /merchant of record/i,
    /\bbeta\b/i,
  ])
    assert.doesNotMatch(body, banned);
});

test('the tax guide says what Tax at checkout does (#352)', () => {
  const { body } = guide('selling-tax');
  // The screen its Help button is on, and the choice that screen offers.
  assert.ok(body.includes(CREATOR_SELLING_WORDS.area.screens.tax.name));
  assert.match(body, /Stripe\s+Tax/);
  // It said this while sellers could already turn tax on.
  assert.doesNotMatch(body, /doesn't add tax/);
});
