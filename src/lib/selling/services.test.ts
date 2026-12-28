// Custom work (#348): what a service item sells, what its sale card keeps
// and compares, what buyers read about it, and how its creator edits the
// deposit and questions. Pure, so no database. Every amount and name here
// is made up. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cardCurrent, onlyServiceChanged } from './current.ts';
import type { LiveItem } from './gates.ts';
import { cardFor, priceTerms } from './price-terms.ts';
import { pageProduct, SECTION_ITEM_TYPES, sectionTakes } from './products.ts';
import { cardOf, readShown } from './sale-card.ts';
import {
  serviceDraftOf,
  serviceDraftProblems,
  withServiceDraft,
} from './service-draft.ts';
import {
  depositLine,
  productPriceWords,
  serviceCardProps,
} from './service-words.ts';
import {
  payNow,
  readService,
  readServiceText,
  serviceOf,
  serviceText,
  type ServiceTerms,
  tierOf,
} from './services.ts';

const WORKSPACE = 'a'.repeat(24);

/** A service as Buildbase answers it (items.get). */
const body = (over: Record<string, unknown> = {}) => ({
  _id: '0'.repeat(23) + '1',
  title: 'Made-up portrait',
  typeKey: 'service',
  status: 'published',
  seller: { subject: { type: 'workspace', id: WORKSPACE } },
  data: { delivery_days: 7 },
  variants: [
    {
      id: 'small',
      label: 'Small',
      prices: [{ id: 'p1', currency: 'usd', mode: 'fixed', amount: 4001 }],
      data: {},
    },
    {
      id: 'large',
      label: 'Large',
      prices: [
        { id: 'old', currency: 'usd', mode: 'fixed', amount: 1, retired: true },
        {
          id: 'p2',
          currency: 'usd',
          mode: 'fixed',
          amount: 9000,
          deposit: { percentBps: 2500 },
        },
      ],
      data: {},
    },
  ],
  questions: [
    {
      slug: 'the-brief',
      title: ' What do you need? ',
      type: 'text',
      required: true,
    },
    { slug: 'name', title: 'Name on it', type: 'text', max: 40 },
    {
      slug: 'style',
      title: 'Style',
      type: 'select',
      options: [
        { value: 'a', label: 'Bold' },
        { value: 'b', label: 'Soft' },
      ],
    },
    {
      slug: 'photo',
      title: 'Your photo',
      type: 'link',
      helpText: 'A share link',
    },
  ],
  ...over,
});

const terms = readService(body()) as ServiceTerms;

const variantsWith = (price: Record<string, unknown>) => [
  {
    id: 'v1',
    prices: [
      { id: 'p1', currency: 'usd', mode: 'fixed', amount: 5000, ...price },
    ],
  },
];

test('a service item reads as its packages, delivery time and questions', () => {
  assert.deepEqual(terms, {
    days: 7,
    tiers: [
      {
        variantId: 'small',
        priceId: 'p1',
        name: 'Small',
        amount: 4001,
        depositBps: null,
      },
      {
        variantId: 'large',
        priceId: 'p2',
        name: 'Large',
        amount: 9000,
        depositBps: 2500,
      },
    ],
    questions: [
      // The form can't post a hyphen, and a text with no limit is a long one.
      {
        key: 'the_brief',
        label: 'What do you need?',
        kind: 'longText',
        required: true,
      },
      {
        key: 'name',
        label: 'Name on it',
        kind: 'text',
        required: false,
        maxLength: 40,
      },
      {
        key: 'style',
        label: 'Style',
        kind: 'choice',
        options: ['Bold', 'Soft'],
        required: false,
      },
      {
        key: 'photo',
        label: 'Your photo',
        help: 'A share link',
        kind: 'link',
        required: false,
      },
    ],
  });
  assert.equal(readService(body({ typeKey: 'download' })), null);
});

test('a delivery time from the packages is their longest, never sooner', () => {
  const [small, large] = body().variants;
  const with_ = (a: unknown, b: unknown) =>
    readService(
      body({
        data: {},
        variants: [
          { ...small, data: { delivery_days: a } },
          { ...large, data: { delivery_days: b } },
        ],
      })
    );
  assert.equal(with_(3, 10)?.days, 10);
  assert.equal(with_(3, undefined), null);
});

test('a service a page can’t sell reads as none', () => {
  const [small, large] = body().variants;
  const four = [1, 2, 3, 4].map((n) => ({
    ...small,
    id: `v${n}`,
    label: `Package ${n}`,
  }));
  const question = { slug: 'q', title: 'Made up?', type: 'text' };
  for (const [why, over] of Object.entries({
    'no delivery time': { data: {} },
    'too long a delivery time': { data: { delivery_days: 61 } },
    'part of a day': { data: { delivery_days: 1.5 } },
    'no package': { variants: [] },
    'four packages': { variants: four },
    'two packages of one name': {
      variants: [small, { ...large, label: 'small' }],
    },
    'a package with no name': { variants: [small, { ...large, label: '' }] },
    'a free price': {
      variants: variantsWith({ mode: 'free', amount: undefined }),
    },
    'a price of 0': { variants: variantsWith({ amount: 0 }) },
    'a deposit of 95%': {
      variants: variantsWith({ deposit: { percentBps: 9500 } }),
    },
    instalments: {
      variants: variantsWith({ installments: { count: 3, interval: 'month' } }),
    },
    'a subscription': {
      variants: variantsWith({ recurring: { interval: 'month' } }),
    },
    'two currencies': {
      variants: [
        small,
        {
          ...large,
          prices: [{ id: 'p2', currency: 'eur', mode: 'fixed', amount: 9000 }],
        },
      ],
    },
    'six questions': {
      questions: [1, 2, 3, 4, 5, 6].map((n) => ({
        ...question,
        slug: `q${n}`,
      })),
    },
    'a kind the page has no field for': {
      questions: [{ ...question, type: 'file' }],
    },
    'a choice of one': {
      questions: [
        { ...question, type: 'select', options: [{ value: 'a', label: 'A' }] },
      ],
    },
    'a question for some packages': {
      questions: [{ ...question, variantIds: ['small'] }],
    },
  }))
    assert.equal(readService(body(over)), null, why);
});

test('the kept text reads back exactly, and only what it writes is taken', () => {
  const text = serviceText(terms);
  assert.deepEqual(readServiceText(text), terms);
  assert.equal(serviceText(readServiceText(text)!), text);
  for (const wrong of [
    null,
    '',
    'not json',
    '{}',
    ` ${text}`,
    text.replace('"days":7', '"days":0'),
    text.replace('4001', '-1'),
    text.replace('2500', '9999'),
    text.replace('{"days"', '{"extra":1,"days"'),
    text.replace('"the_brief"', '"The brief"'),
  ])
    assert.equal(readServiceText(wrong), null, String(wrong).slice(0, 40));
  assert.deepEqual(serviceOf({ typeKey: 'service', service: text }), terms);
  assert.equal(serviceOf({ typeKey: 'download', service: text }), null);
});

test('a deposit and the rest always add up to the price', () => {
  assert.deepEqual(payNow({ amount: 9000, depositBps: 2500 }), {
    now: 2250,
    later: 6750,
  });
  assert.deepEqual(payNow({ amount: 4001, depositBps: 5000 }), {
    now: 2001,
    later: 2000,
  });
  assert.deepEqual(payNow({ amount: 4001, depositBps: null }), {
    now: 4001,
    later: 0,
  });
});

test('the buyer picks one of the packages, or needn’t with one', () => {
  assert.equal(tierOf(terms, 'large')?.priceId, 'p2');
  assert.equal(tierOf(terms, 'gone'), null);
  assert.equal(tierOf(terms, null), null);
  const one = { ...terms, tiers: [terms.tiers[0]] };
  assert.equal(tierOf(one, null)?.variantId, 'small');
  assert.equal(tierOf(one, 'large'), null);
});

const live = (service: ServiceTerms | null): LiveItem => ({
  id: body()._id,
  title: 'Made-up portrait',
  typeKey: 'service',
  seller: { type: 'workspace', id: WORKSPACE },
  service,
  variants: [
    { id: 'small', prices: [{ id: 'p1', currency: 'usd', amount: 4001 }] },
    { id: 'large', prices: [{ id: 'p2', currency: 'usd', amount: 9000 }] },
  ],
});

test('only a Service section takes a service, and only a complete one', () => {
  for (const [section, types] of Object.entries(SECTION_ITEM_TYPES))
    assert.equal(
      types.includes('service'),
      section === 'service-card',
      section
    );
  const { types, modes } = sectionTakes('service-card');
  assert.deepEqual(
    pageProduct(live(terms), WORKSPACE, types, modes)?.service,
    terms
  );
  assert.equal(pageProduct(live(null), WORKSPACE, types, modes), null);
  assert.equal(pageProduct(live(terms), 'b'.repeat(24), types, modes), null);
});

test('a press confirms every package, the delivery time and the questions', () => {
  const sell = { itemId: body()._id, variantId: 'small', priceId: 'p1' };
  const card = cardOf(sell, live(terms), ['fixed']);
  assert.ok(card);
  assert.equal(card.service, serviceText(terms));
  const changed = (over: Partial<ServiceTerms>) => {
    const item = live({ ...terms, ...over });
    const price = item.variants[0].prices[0];
    return cardFor(item, 'small', price, priceTerms(price)!);
  };
  assert.equal(cardCurrent(card, changed({})), true);
  for (const [why, over] of Object.entries({
    days: { days: 8 },
    'another package’s price': {
      tiers: [terms.tiers[0], { ...terms.tiers[1], amount: 9100 }],
    },
    deposit: {
      tiers: [{ ...terms.tiers[0], depositBps: 5000 }, terms.tiers[1]],
    },
    questions: { questions: terms.questions.slice(1) },
  })) {
    assert.equal(cardCurrent(card, changed(over)), false, why);
    assert.equal(onlyServiceChanged(card, changed(over)), true, why);
  }
  assert.equal(onlyServiceChanged(card, changed({})), false);
  assert.equal(
    onlyServiceChanged(card, { ...changed({ days: 8 }), amount: 5 }),
    false
  );

  // The press's body: the text as written, or refused.
  const shown = {
    card,
    feeRuleHash: 'f'.repeat(64),
    termsVersion: 'made-up-1',
  };
  assert.equal(readShown(shown)?.card.service, card.service);
  assert.equal(readShown({ ...shown, card: { ...card, service: '{}' } }), null);
});

const WORDS = {
  amount: (now: string) => `${now} now`,
  share: (percent: string) => `${percent}% now`,
};

test('the section says the lowest price, every package and one deposit', () => {
  assert.deepEqual(serviceCardProps(terms, 'usd', WORDS), {
    price: '$40.01',
    tiers: [
      { name: 'Small', price: '$40.01' },
      { name: 'Large', price: '$90' },
    ],
    deliveryDays: 7,
  });
  const both = {
    ...terms,
    tiers: terms.tiers.map((one) => ({ ...one, depositBps: 5000 })),
  };
  assert.equal(depositLine(both, 'usd', WORDS), '50% now');
  const one = { ...both, tiers: [both.tiers[1]] };
  assert.deepEqual(serviceCardProps(one, 'usd', WORDS), {
    price: '$90',
    deliveryDays: 7,
    deposit: '$45 now',
  });
  const words = {
    payWhatYouWant: String,
    free: 'Free',
    from: (least: string) => `From ${least}`,
    aMonth: (price: string) => `${price} a month`,
  };
  const product = { amount: 4001, currency: 'usd' };
  assert.equal(
    productPriceWords({ ...product, service: terms }, words),
    'From $40.01'
  );
  assert.equal(
    productPriceWords(
      { ...product, service: { ...terms, tiers: [terms.tiers[0]] } },
      words
    ),
    '$40.01'
  );
  assert.equal(productPriceWords(product, words), '$40.01');
});

let made = 0;
const newId = (prefix: string) => `${prefix}_new${(made += 1)}`;

test('the creator’s deposit and questions are saved into the item', () => {
  const item = body();
  const draft = serviceDraftOf(item);
  assert.equal(draft.deposit, '25');
  assert.deepEqual(
    draft.questions.map((one) => one.kind),
    ['longText', 'text', 'choice', 'link']
  );
  const next = withServiceDraft(
    item,
    {
      deposit: '50',
      questions: [
        draft.questions[2],
        {
          slug: null,
          label: ' Which size? ',
          help: '',
          kind: 'longText',
          options: '',
          required: true,
        },
      ],
    },
    { soldPriceIds: ['p2'], newId }
  );
  assert.ok(next);
  assert.equal(next.title, item.title);
  const [small, large] = next.variants as {
    prices: Record<string, unknown>[];
  }[];
  assert.deepEqual(small.prices, [
    {
      id: 'p1',
      currency: 'usd',
      mode: 'fixed',
      amount: 4001,
      deposit: { percentBps: 5000 },
    },
  ]);
  // A sold price can't change: it retires, and a new one takes its place.
  assert.deepEqual(
    large.prices.map((one) => [one.id === 'p2', one.retired === true]),
    [
      [false, true],
      [true, true],
      [false, false],
    ]
  );
  assert.deepEqual(large.prices[2].deposit, { percentBps: 5000 });
  assert.deepEqual(next.questions, [
    {
      slug: 'style',
      title: 'Style',
      type: 'select',
      required: false,
      options: [
        { value: 'a1', label: 'Bold' },
        { value: 'a2', label: 'Soft' },
      ],
    },
    {
      slug: 'q1',
      title: 'Which size?',
      type: 'text',
      max: 2000,
      required: true,
    },
  ]);
  // The work itself, for the order to have something to deliver.
  assert.deepEqual(
    (next.benefits as { kind: string }[]).map((one) => one.kind),
    ['manual']
  );
  const saved = readService(next);
  assert.ok(saved);
  assert.deepEqual(
    saved.tiers.map((one) => one.depositBps),
    [5000, 5000]
  );
  // No deposit takes it off, and an item with the work keeps its own.
  const off = withServiceDraft(
    {
      ...next,
      benefits: [{ id: 'mine', kind: 'manual' }],
      variants: [{ ...small, benefitIds: ['other'] }],
    },
    { deposit: null, questions: [] },
    { newId }
  );
  assert.deepEqual(off?.benefits, [{ id: 'mine', kind: 'manual' }]);
  assert.deepEqual(
    (off?.variants as { benefitIds: string[] }[])[0].benefitIds,
    ['other', 'mine']
  );
  assert.equal(
    readService({ ...off, typeKey: 'service' })?.tiers[0].depositBps,
    null
  );
});

test('a draft with a problem isn’t saved', () => {
  const question = {
    slug: null,
    label: 'Made up?',
    help: '',
    kind: 'text',
    options: '',
    required: true,
  } as const;
  assert.equal(
    serviceDraftProblems({ deposit: null, questions: [question] }),
    null
  );
  for (const deposit of ['', '5', '95', '12.5', 'half'])
    assert.equal(
      serviceDraftProblems({ deposit, questions: [] })?.deposit,
      true,
      deposit
    );
  assert.deepEqual(
    serviceDraftProblems({
      deposit: '10',
      questions: [
        { ...question, label: ' ' },
        { ...question, kind: 'choice', options: 'One\nOne' },
      ],
    }),
    { deposit: false, questions: ['label', 'options'] }
  );
  const options = { newId };
  assert.equal(
    withServiceDraft(body(), { deposit: '5', questions: [] }, options),
    null
  );
  assert.equal(
    withServiceDraft(
      body(),
      { deposit: null, questions: Array(6).fill(question) },
      options
    ),
    null
  );
});
