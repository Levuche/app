import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { readGuide } from '../help.ts';
import { CREATOR_SELLING_WORDS } from '../selling-copy.ts';
import { SELLING_HELP } from './help-places.ts';
import { SELLING_TABS } from './tabs.ts';

const guide = (slug: string) =>
  readGuide(
    slug,
    readFileSync(
      new URL(`../../../docs/help/${slug}.md`, import.meta.url),
      'utf8'
    )
  );

test('every Selling screen has a Help place that exists (#1040)', () => {
  for (const tab of SELLING_TABS) {
    const help = SELLING_HELP[tab];
    assert.ok(help, `${tab}: a guide`);
    const found = guide(help.guide);
    assert.notEqual(
      found.title,
      found.slug,
      `${tab}: ${help.guide} is a guide`
    );
    if (!help.place) continue;
    assert.ok(
      found.blocks.some(
        (block) => block.type === 'heading' && block.id === help.place
      ),
      `${tab}: docs/help/${help.guide}.md has no heading with the id "${help.place}"`
    );
  }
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
