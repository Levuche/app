// The buy page of custom work (#395): what it draws, and what it takes
// from a buyer's form. Every amount, name and answer here is made up. Run
// with `npm test`.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { BUYER_SELLING_WORDS } from '../selling-copy.ts';
import { CARD_FIELD, readServiceForm, serviceSummary } from './service-buy.ts';
import type { ServiceTerms } from './services.ts';

const WORDS = BUYER_SELLING_WORDS.service.buy;
const TERMS: ServiceTerms = {
  days: 7,
  tiers: [
    {
      variantId: 'small',
      priceId: 'p1',
      name: 'Small',
      amount: 4000,
      depositBps: 5000,
    },
    {
      variantId: 'large',
      priceId: 'p2',
      name: 'Large',
      amount: 9000,
      depositBps: null,
    },
  ],
  questions: [
    { key: 'brief', label: 'Brief?', kind: 'longText', required: true },
    {
      key: 'name',
      label: 'Name?',
      kind: 'text',
      required: false,
      maxLength: 5,
    },
    {
      key: 'style',
      label: 'Style?',
      kind: 'choice',
      options: ['Bold', 'Soft'],
      required: true,
    },
    { key: 'photo', label: 'Photo?', kind: 'link', required: false },
  ],
};
const ONE = { ...TERMS, tiers: [TERMS.tiers[0]] };

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
};
const DEPOSIT = { variant: 'small', euConsent: 'yes' };
const GOOD = {
  variant: 'large',
  'q.brief': '  A cat\r\nasleep\u0000 ',
  'q.style': 'Soft',
};

test('several packages are picked from, each with its price, deposit and spots', () => {
  const stock = { small: 2, large: 0 };
  assert.deepEqual(serviceSummary(TERMS, 'usd', stock, WORDS, 'small'), {
    card: { later: null, sometimes: true },
    deliveryLine: 'Delivered within 7 days of your order.',
    questions: TERMS.questions,
    choices: {
      label: 'Pick a package',
      options: [
        {
          value: 'small',
          name: 'Small',
          price: '$40',
          detail: 'Pay $20 now and $20 when it’s ready. Only 2 spots left.',
        },
        { value: 'large', name: 'Large', price: '$90', soldOut: true },
      ],
      selected: 'small',
    },
  });
  // A package that isn't one of them is never drawn as picked.
  assert.equal(
    serviceSummary(TERMS, 'usd', {}, WORDS, 'gone').choices?.selected,
    undefined
  );
});

test('one package says its deposit and spots beside its price', () => {
  assert.deepEqual(serviceSummary(ONE, 'usd', { small: 1 }, WORDS), {
    deliveryLine: 'Delivered within 7 days of your order.',
    questions: TERMS.questions,
    deposit: { now: '$20', later: '$20' },
    card: { later: '$20', sometimes: false },
    left: 1,
  });
  // Plenty left, or not counted, isn't said.
  for (const left of [6, null])
    assert.equal(
      'left' in serviceSummary(ONE, 'usd', { small: left }, WORDS),
      false
    );
});

test('a good form gives the package and the answers, with their questions', () => {
  const read = readServiceForm(form(GOOD), TERMS);
  assert.ok('tier' in read);
  assert.equal(read.tier.priceId, 'p2');
  assert.deepEqual(read.answers, [
    { key: 'brief', question: 'Brief?', answer: 'A cat\nasleep' },
    { key: 'style', question: 'Style?', answer: 'Soft' },
  ]);
  // A field no question asks for, or a price, is never read.
  const more = readServiceForm(
    form({ ...GOOD, 'q.other': 'x', amount: '1', priceId: 'cheap' }),
    TERMS
  );
  assert.ok('tier' in more);
  assert.equal(more.tier.amount, 9000);
  assert.equal(more.answers.length, 2);
});

test('each answer is held to its question, and comes back to be fixed', () => {
  for (const [why, fields, wrong] of [
    ['empty', { 'q.brief': '  ' }, 'brief'],
    ['too long', { 'q.brief': 'x'.repeat(2001) }, 'brief'],
    ['past its own limit', { 'q.name': 'Too long' }, 'name'],
    ['not a choice', { 'q.style': 'Loud' }, 'style'],
    ['http', { 'q.photo': 'http://example.com/a' }, 'photo'],
    ['a script', { 'q.photo': 'javascript:alert(1)' }, 'photo'],
    ['a sign-in', { 'q.photo': 'https://a:b@example.com' }, 'photo'],
  ] as const) {
    const read = readServiceForm(form({ ...GOOD, ...fields }), TERMS);
    assert.ok('invalid' in read, why);
    assert.deepEqual(read.invalid, { answers: { [wrong]: true } }, why);
    assert.equal(read.values.variant, 'large');
    assert.equal(read.values.answers.style !== undefined, true);
  }
  // Counted as a person reads them, not in bytes.
  assert.ok(
    'tier' in
      readServiceForm(form({ ...GOOD, 'q.brief': '🎨'.repeat(2000) }), TERMS)
  );
});

test('a card is kept only for a deposit, and only once the buyer agreed', () => {
  // The box says when, how much and that it's once.
  const card = (terms: ServiceTerms) => {
    const { card: later } = serviceSummary(terms, 'usd', {}, WORDS);
    return later ? WORDS.card('Sam', later) : null;
  };
  assert.equal(
    card(ONE),
    'I agree that my card is kept and charged the last $20, once, when Sam says my order is ready.'
  );
  assert.equal(
    card({ ...TERMS, tiers: [ONE.tiers[0], ONE.tiers[0]] }),
    'I agree that my card is kept and charged the rest of the price, once, when Sam says my order is ready.'
  );
  assert.match(card(TERMS) ?? '', /^If my package takes a deposit, I agree/);
  const whole = { ...TERMS, tiers: [TERMS.tiers[1]] };
  assert.equal(card(whole), null);

  // Not ticked, or anything but its own yes, is a no.
  for (const value of ['', 'no', 'on']) {
    const read = readServiceForm(
      form({ ...GOOD, ...DEPOSIT, [CARD_FIELD]: value }),
      TERMS
    );
    assert.ok('invalid' in read, value);
    assert.deepEqual(read.invalid, { card: true }, value);
  }
  const yes = readServiceForm(form({ ...GOOD, ...DEPOSIT }), TERMS);
  assert.ok('tier' in yes);
  assert.equal(yes.card, true);
  // A package paid whole now keeps no card, ticked or not.
  for (const more of [form(GOOD), form({ ...GOOD, [CARD_FIELD]: 'yes' })]) {
    const read = readServiceForm(more, TERMS);
    assert.ok('tier' in read);
    assert.equal(read.card, false);
  }
});

test('where a buyer can cancel, the box asks for the work to start, whatever is paid', () => {
  assert.equal(
    'start' in serviceSummary(TERMS, 'usd', {}, WORDS, undefined, false),
    false
  );
  assert.equal(
    serviceSummary(TERMS, 'usd', {}, WORDS, undefined, true).start,
    true
  );
  // GOOD picks a package paid whole: the yes is still needed.
  const no = readServiceForm(form(GOOD), TERMS, true);
  assert.ok('invalid' in no);
  assert.deepEqual(no.invalid, { card: true });
  const yes = readServiceForm(
    form({ ...GOOD, [CARD_FIELD]: 'yes' }),
    TERMS,
    true
  );
  assert.ok('tier' in yes);
  assert.equal(yes.card, false);
  // Its words say how long, what is owed, and when it's too late.
  assert.match(WORDS.start('Sam'), /^I ask Sam to start my order now\./);
  assert.match(
    WORDS.start('Sam'),
    /14 days.*pay only for the work already done/
  );
});

test('no AI agent tool reads buyers’ answers', () => {
  const agent = join(import.meta.dirname, '..', 'agent');
  for (const file of readdirSync(agent).filter((one) => one.endsWith('.ts'))) {
    const source = readFileSync(join(agent, file), 'utf8');
    assert.doesNotMatch(
      source,
      /order_answers|service_orders|serviceOrderStore/,
      file
    );
  }
});

test('a package must be picked when there are several', () => {
  for (const variant of ['', 'gone', 'p2']) {
    const read = readServiceForm(form({ ...GOOD, variant }), TERMS);
    assert.ok('invalid' in read, variant);
    assert.deepEqual(read.invalid, { variant: true }, variant);
  }
  const { variant: _none, ...rest } = GOOD;
  const one = readServiceForm(form({ ...rest, [CARD_FIELD]: 'yes' }), ONE);
  assert.ok('tier' in one);
  assert.equal(one.tier.variantId, 'small');
});
