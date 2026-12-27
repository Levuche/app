// Every selling word a creator or buyer reads (#194): no banned word, no
// money number, and words for every state and gate. Run with `npm test`.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const {
  BUY_STATES,
  BUYER_SELLING_WORDS,
  CREATOR_SELLING_WORDS,
  FAN_AFFILIATE_WORDS,
  SECTION_PACK_WORDS,
  SELL_STATES,
  SELLING_GATES,
  STRIPE_AGREEMENT_SENTENCE,
} = await import('./selling-copy.ts');

/** Placeholder values for the words' parameters, as the boards write them. */
const VALUES = ['[A]', '[B]', '[C]', '[D]'];

/**
 * Every string in `words`, with each function called on placeholder
 * values, paired with where it is (for the failure message).
 */
function strings(words: unknown, at = ''): [string, string][] {
  if (typeof words === 'string') return [[at, words]];
  if (typeof words === 'function')
    return strings(
      (words as (...v: string[]) => unknown)(...VALUES),
      `${at}()`
    );
  if (words && typeof words === 'object')
    return Object.entries(words).flatMap(([key, value]) =>
      strings(value, at ? `${at}.${key}` : key)
    );
  return [];
}

/** Banned in selling copy (levuche-selling "Words", levuche-brand glossary). */
const BANNED: [string, RegExp][] = [
  ['beta', /\bbeta\b/i],
  ['approval', /\bapprov/i],
  ['waitlist', /\bwait[- ]?list/i],
  ['Buildbase', /build ?base/i],
  ['Stripe Connect', /stripe connect/i],
  ['merchant of record', /merchant of record/i],
  ['platform fee', /platform fee/i],
  // A tip is support for the creator, never a gift to a cause (#361).
  ['donation', /\bdonat/i],
  ['charity', /\bcharit/i],
  // A free claim gets the download, nothing more (#365): nobody becomes a
  // subscriber or joins a list.
  ['subscriber', /\bsubscri/i],
  ['mailing list', /mailing list|newsletter|marketing/i],
];

/** A creator sells a product; "pack" is only Levuche's section packs. */
const PACK: [string, RegExp] = ['pack', /\bpacks?\b/i];

const banned = (text: string, rules: [string, RegExp][]) =>
  rules.filter(([, rule]) => rule.test(text)).map(([word]) => word);

const CREATOR_AND_BUYER = [
  ...strings(CREATOR_SELLING_WORDS, 'creator'),
  ...strings(BUYER_SELLING_WORDS, 'buyer'),
  ...strings(FAN_AFFILIATE_WORDS, 'fan'),
];
const PACK_WORDS = strings(SECTION_PACK_WORDS, 'pack');

test('the words are all there', () => {
  // Enough strings that a broken walk can't pass by finding none.
  assert.ok(CREATOR_AND_BUYER.length > 100);
  assert.ok(PACK_WORDS.length > 5);
  for (const [at, text] of [...CREATOR_AND_BUYER, ...PACK_WORDS])
    assert.notEqual(text.trim(), '', `${at} is empty`);
});

test('creator and buyer selling words hold no banned word, "pack" included', () => {
  for (const [at, text] of CREATOR_AND_BUYER)
    assert.deepEqual(
      banned(text, [...BANNED, PACK]),
      [],
      `${at}: “${text}” has a banned word`
    );
});

test('section pack words may say "pack", and nothing else banned', () => {
  assert.ok(PACK_WORDS.some(([, text]) => PACK[1].test(text)));
  for (const [at, text] of PACK_WORDS)
    assert.deepEqual(banned(text, BANNED), [], `${at}: “${text}”`);
});

test('Stripe’s agreement sentence is the one exemption', () => {
  // It names Stripe's own agreement, so the check would refuse it…
  assert.deepEqual(banned(STRIPE_AGREEMENT_SENTENCE, BANNED), [
    'Stripe Connect',
  ]);
  // …and it lives only in its own constant.
  assert.ok(
    CREATOR_AND_BUYER.every(([, text]) => text !== STRIPE_AGREEMENT_SENTENCE)
  );
  // The check itself catches each banned word (made-up lines).
  assert.deepEqual(banned('Join the beta waitlist', BANNED), [
    'beta',
    'waitlist',
  ]);
  assert.deepEqual(banned('Your pack is on sale', [PACK]), ['pack']);
  assert.deepEqual(banned('Your package is ready', [PACK]), []);
});

test('no price, fee or percent is written in the words', () => {
  const money = /[$€£]\s*\d|\d\s*%|\d+\s*(cents?|dollars?)\b/i;
  for (const [at, text] of [...CREATOR_AND_BUYER, ...PACK_WORDS])
    assert.doesNotMatch(text, money, `${at}: “${text}”`);
  // Placeholders go through: the fee comes from the page's fee rule.
  assert.equal(
    CREATOR_SELLING_WORDS.saleSplit.levucheFee('[FEE]'),
    'Levuche fee ([FEE]%)'
  );
  assert.equal(
    CREATOR_SELLING_WORDS.saleCard.smallPrint('[FEE]').after,
    ', and Levuche’s fee is [FEE]%.'
  );
});

test('every sell state on the page has its words', () => {
  assert.deepEqual([...SELL_STATES].sort(), [
    'idle',
    'not_taking_orders',
    'sold_out',
    'unavailable',
  ]);
  assert.deepEqual(
    Object.keys(BUYER_SELLING_WORDS.sellState).sort(),
    [...SELL_STATES].sort()
  );
  for (const state of SELL_STATES)
    assert.ok(BUYER_SELLING_WORDS.sellState[state].trim(), state);
});

test('every /buy state has a title and a way back', () => {
  assert.deepEqual(
    Object.keys(BUYER_SELLING_WORDS.buyState).sort(),
    [...BUY_STATES].sort()
  );
  for (const state of BUY_STATES)
    assert.ok(BUYER_SELLING_WORDS.buyState[state].title.trim(), state);
  assert.equal(BUYER_SELLING_WORDS.backToPage, 'Back to the page');
});

test('a section whose product is not on sale is told so without "any more" (#1039)', () => {
  // The product may never have been on sale: a draft picked by an agent, or
  // one the creator hasn't published yet. The line is true either way and
  // says both ways out.
  const { line, fix } = CREATOR_SELLING_WORDS.publish.needsAFix['product-gone'];
  const words = line('Featured product', '');
  assert.equal(
    words,
    'Featured product: its product isn’t on sale. Publish it in your Store, under Products, or pick another.'
  );
  assert.doesNotMatch(words, /any more/);
  assert.equal(fix?.(''), 'Pick a product');
});

test('every selling gate has a Needs a fix line and a fix button', () => {
  const { needsAFix } = CREATOR_SELLING_WORDS.publish;
  for (const gate of SELLING_GATES) {
    const words =
      gate === 'pack-missing'
        ? SECTION_PACK_WORDS.needsAFix['pack-missing']
        : needsAFix[gate];
    assert.ok(words, `${gate} has no words`);
    assert.ok(words.line('[Section]', '[B]').trim(), gate);
    assert.ok(words.fix?.('[A]', '[B]').trim(), `${gate} has no fix button`);
  }
  assert.deepEqual(
    Object.keys(needsAFix).sort(),
    SELLING_GATES.filter((gate) => gate !== 'pack-missing').sort()
  );
  // A section's line names the section.
  assert.equal(
    needsAFix['price-changed'].line('Featured product', '$[NEW PRICE]'),
    'Featured product: its price changed to $[NEW PRICE]. Confirm the new price to put it back on sale.'
  );
});

test('pages with no selling behind them promise none', () => {
  // levuche.page's intro and missing pages, the app's description and the
  // sign-in page: nothing sells there yet, so they mustn't say it does. When
  // selling opens on a page, its words come from selling-copy.ts, shown only
  // when sellingOpen(site) is true.
  const promise =
    /\b(sell|sells|selling|sold|shop|buyers?|checkout|pay by card|get paid)\b/i;
  for (const file of [
    '../../sites/src/render.tsx',
    './site.ts',
    '../app/unauthorized.tsx',
  ]) {
    const source = readFileSync(new URL(file, import.meta.url), 'utf8');
    assert.doesNotMatch(source, promise, file);
  }
});

test('a free claim is counted as people who claimed (#365)', () => {
  assert.equal(
    CREATOR_SELLING_WORDS.productsTable.claimed(1),
    '1 person claimed'
  );
  assert.equal(
    CREATOR_SELLING_WORDS.productsTable.claimed(3),
    '3 people claimed'
  );
});

test('a table’s search hint is short enough to show whole in its box', () => {
  // Seen on the live Orders tab: a longer hint was cut off in the box. The
  // products hint is the longest one seen to fit.
  const longest = CREATOR_SELLING_WORDS.productsTable.searchHint.length;
  assert.ok(
    CREATOR_SELLING_WORDS.ordersTable.searchHint.length <= longest,
    CREATOR_SELLING_WORDS.ordersTable.searchHint
  );
});

test('the first product step says a draft doesn’t count', () => {
  // The step counts published and unlisted products only. Seen on live: a
  // page with two drafts was told to add its first product, with nothing
  // saying why. The title is the owner's to change (see selling-copy.ts).
  const step = CREATOR_SELLING_WORDS.startSelling.steps.firstProduct;
  assert.match(step.body, /put it on sale/);
  assert.match(step.body, /draft doesn’t count/i);
});

test('a product’s files say the list is the page’s and a release is the product’s', () => {
  // Seen on live: each of two products listed both products' files, since
  // the files are the page's. Only a product's releases reach its buyers.
  const lead = CREATOR_SELLING_WORDS.productsTable.sheet.filesLead;
  assert.match(lead, /every file uploaded for your page/);
  assert.match(lead, /only the files in its releases/);
});
