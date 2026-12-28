// Whether a creator's Put on sale press and Seller terms still hold
// (current.ts, #186), and the three switches (switches.ts). Pure, so no
// database. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  type AgreementVersion,
  CARD_KEYS,
  cardCurrent,
  nextTermsToAgree,
  onlyLengthChanged,
  pageTermsCurrent,
  pressedCard,
  type SaleCard,
} from './current.ts';
import { agreementsSkipped, sellingOpen, sellingVisible } from './switches.ts';

const card: SaleCard = {
  itemId: '64b000000000000000000001',
  variantId: 'default',
  priceId: 'usd-1200',
  amount: 1200,
  currency: 'usd',
  typeKey: 'download',
};

const changed: { [K in keyof SaleCard]: SaleCard[K] } = {
  itemId: '64b000000000000000000002',
  variantId: 'large',
  priceId: 'usd-1500',
  amount: 1500,
  currency: 'eur',
  typeKey: 'course',
  priceMode: 'pwyw',
  minimum: 500,
  suggested: 900,
  maximum: 5000,
  choices: 'default:usd-1200:1200,large:usd-1500:1500',
  minutes: 45,
  service: 'another service’s details',
  membership: 'another membership’s tiers',
};

/** A pay what you want card (#357): every amount made up. */
const pwyw: SaleCard = {
  ...card,
  amount: 500,
  priceMode: 'pwyw',
  minimum: 500,
  suggested: 900,
  maximum: null,
};

test('a press holds while the section sells the same thing at the same price', () => {
  assert.equal(cardCurrent(card, { ...card }), true);
  // Currencies are compared without case.
  assert.equal(cardCurrent(card, { ...card, currency: 'USD' }), true);
});

test('changing any one key of the card makes the press stale', () => {
  assert.deepEqual(
    [...CARD_KEYS],
    [
      'itemId',
      'variantId',
      'priceId',
      'amount',
      'currency',
      'typeKey',
      'priceMode',
      'minimum',
      'suggested',
      'maximum',
      'choices',
      'minutes',
      'service',
      'membership',
    ]
  );
  for (const key of CARD_KEYS)
    assert.equal(
      cardCurrent(card, { ...card, [key]: changed[key] }),
      false,
      `${key} changed`
    );
});

test('a call’s new length alone is named, not its price (#369)', () => {
  const call: SaleCard = { ...card, typeKey: 'call', minutes: 30 };
  assert.equal(onlyLengthChanged(call, { ...call }), false);
  assert.equal(onlyLengthChanged(call, { ...call, minutes: 45 }), true);
  assert.equal(
    onlyLengthChanged(call, { ...call, minutes: 45, amount: 1300 }),
    false
  );
  assert.equal(onlyLengthChanged(null, call), false);
});

test('pay what you want: each of its keys makes the press stale (#357)', () => {
  assert.equal(cardCurrent(pwyw, { ...pwyw }), true);
  for (const [key, value] of [
    ['priceMode', 'fixed'],
    ['minimum', 600],
    ['suggested', null],
    ['suggested', 1000],
    ['maximum', 9000],
  ] as const)
    assert.equal(
      cardCurrent(pwyw, { ...pwyw, [key]: value }),
      false,
      `${key} changed to ${value}`
    );
  // A press from before pay what you want is a fixed price, with none.
  assert.equal(
    cardCurrent(card, {
      ...card,
      priceMode: 'fixed',
      minimum: null,
      suggested: null,
      maximum: null,
    }),
    true
  );
});

test('a saved pay what you want press read back keeps all its keys and holds', () => {
  // A sale_confirmations row as records.ts reads it, with a field the
  // checks never compare.
  const row = {
    ...pwyw,
    id: 'press-1',
    confirmedAt: '2026-12-10T08:24:15.000Z',
    blockId: 'block-1',
  };
  const pressed = pressedCard(row);
  for (const key of CARD_KEYS) assert.equal(pressed[key], pwyw[key], key);
  assert.equal(pressed.id, 'press-1');
  assert.equal(pressed.confirmedAt, '2026-12-10T08:24:15.000Z');
  assert.equal('blockId' in pressed, false);
  // Before the fix the context kept only the fixed-price keys, so a pay
  // what you want section always read as "price changed".
  assert.equal(cardCurrent(pressed, pwyw), true);
});

test('a press never made, or a section with nothing on sale, is not current', () => {
  assert.equal(cardCurrent(null, card), false);
  assert.equal(cardCurrent(card, null), false);
  assert.equal(cardCurrent(undefined, undefined), false);
});

test('nothing but the card keys counts: extra fields change nothing', () => {
  const pressed = { ...card, feeRuleHash: 'a'.repeat(64), termsVersion: '1' };
  const now = { ...card, feeRuleHash: 'b'.repeat(64), termsVersion: '2' };
  assert.equal(cardCurrent(pressed, now), true);
});

const hash = (n: number) => String(n).repeat(64).slice(0, 64);
const versions: AgreementVersion[] = [
  {
    version: '2026-12-01',
    effectiveAt: '2026-12-01T00:00:00.000Z',
    textHash: hash(1),
  },
  {
    version: '2027-02-01',
    effectiveAt: '2027-02-01T00:00:00.000Z',
    textHash: hash(2),
  },
];
const before = new Date('2027-01-15T00:00:00.000Z');
const after = new Date('2027-03-01T00:00:00.000Z');

test('the accepted version in effect, with the text shown, is current', () => {
  assert.deepEqual(
    pageTermsCurrent(
      { version: '2026-12-01', textHash: hash(1) },
      versions,
      before
    ),
    { current: true, version: '2026-12-01' }
  );
});

test('a version not yet in effect does not count until its day', () => {
  // Accepting the next one early doesn't make the page current before it.
  assert.deepEqual(
    pageTermsCurrent(
      { version: '2027-02-01', textHash: hash(2) },
      versions,
      before
    ),
    { current: false, reason: 'new-version', version: '2026-12-01' }
  );
  assert.deepEqual(
    pageTermsCurrent(
      { version: '2027-02-01', textHash: hash(2) },
      versions,
      after
    ),
    { current: true, version: '2027-02-01' }
  );
});

test('a new version in effect, no acceptance or no version is stale', () => {
  assert.deepEqual(
    pageTermsCurrent(
      { version: '2026-12-01', textHash: hash(1) },
      versions,
      after
    ),
    { current: false, reason: 'new-version', version: '2027-02-01' }
  );
  assert.deepEqual(pageTermsCurrent(null, versions, after), {
    current: false,
    reason: 'not-accepted',
    version: '2027-02-01',
  });
  assert.deepEqual(
    pageTermsCurrent(null, versions, new Date('2026-01-01T00:00:00.000Z')),
    { current: false, reason: 'no-version', version: null }
  );
});

test('a known version whose text changed fails closed', () => {
  assert.deepEqual(
    pageTermsCurrent(
      { version: '2026-12-01', textHash: hash(3) },
      versions,
      before
    ),
    { current: false, reason: 'text-changed', version: '2026-12-01' }
  );
});

test('a terms bump leaves every card current and only the terms stale', () => {
  const accepted = { version: '2026-12-01', textHash: hash(1) };
  const cards = [card, { ...card, itemId: changed.itemId }];
  assert.ok(cards.every((one) => cardCurrent(one, { ...one })));
  assert.equal(pageTermsCurrent(accepted, versions, before).current, true);
  // The bump takes effect: the presses still hold, the page's terms don't.
  assert.ok(cards.every((one) => cardCurrent(one, { ...one })));
  assert.equal(pageTermsCurrent(accepted, versions, after).current, false);
});

test('a page takes orders only with every switch on, and shows sections without the kill switch', () => {
  for (const built of [true, false])
    for (const killSwitchOn of [true, false])
      for (const sellingAllowed of [true, false]) {
        const env = built ? { SELLING: 'on' } : {};
        assert.equal(
          sellingOpen({ sellingAllowed }, { env, killSwitchOn }),
          built && killSwitchOn && sellingAllowed,
          JSON.stringify({ built, killSwitchOn, sellingAllowed })
        );
        assert.equal(
          sellingVisible({ sellingAllowed }, env),
          built && sellingAllowed
        );
      }
  // Only the exact word turns the deploy's setting on.
  assert.equal(
    sellingVisible({ sellingAllowed: true }, { SELLING: 'yes' }),
    false
  );
});

// A new Seller terms version (#198): agreed once per page, early or late,
// with an injected clock either side of its date.
const v1 = versions[0];
const v2 = versions[1];
const agreedV1 = { version: v1.version, textHash: v1.textHash };
const agreedV2 = { version: v2.version, textHash: v2.textHash };

test('agreeing early to the next version keeps the page current, before and after its date', () => {
  // Agreed to the one in effect, then early to the next: current throughout.
  assert.deepEqual(pageTermsCurrent([agreedV1, agreedV2], versions, before), {
    current: true,
    version: v1.version,
  });
  assert.deepEqual(pageTermsCurrent([agreedV1, agreedV2], versions, after), {
    current: true,
    version: v2.version,
  });
  // Without agreeing to the next one, its date makes the page stale.
  assert.deepEqual(pageTermsCurrent([agreedV1], versions, after), {
    current: false,
    reason: 'new-version',
    version: v2.version,
  });
  // A late Agree after the date makes it current again at once.
  assert.equal(
    pageTermsCurrent([agreedV1, agreedV2], versions, after).current,
    true
  );
});

test('the next version to agree to: none before it is announced, then it, then none', () => {
  const announced = versions.map((one, at) => ({
    ...one,
    announcedAt:
      at === 0 ? '2026-11-01T00:00:00.000Z' : '2026-12-20T00:00:00.000Z',
  }));
  const quiet = new Date('2026-12-10T00:00:00.000Z');
  // A page that never agreed is asked by Start selling, not here.
  assert.equal(nextTermsToAgree([], announced, before), null);
  // Not announced yet: nothing to show.
  assert.equal(nextTermsToAgree([agreedV1], announced, quiet), null);
  // Announced, date still to come.
  assert.deepEqual(nextTermsToAgree([agreedV1], announced, before), {
    version: announced[1],
    inEffect: false,
  });
  // Its date has come and it isn't agreed: still asked, now in effect.
  assert.deepEqual(nextTermsToAgree([agreedV1], announced, after), {
    version: announced[1],
    inEffect: true,
  });
  // Agreed once for the page: nothing more to ask, either side of the date.
  assert.equal(nextTermsToAgree([agreedV1, agreedV2], announced, before), null);
  assert.equal(nextTermsToAgree([agreedV1, agreedV2], announced, after), null);
  // An agreement whose text changed doesn't count as agreed.
  assert.deepEqual(
    nextTermsToAgree(
      [agreedV1, { ...agreedV2, textHash: hash(9) }],
      announced,
      before
    )?.version.version,
    v2.version
  );
});

test('the dev-only agreements skip never applies to a production build', () => {
  const saved = {
    environment: process.env.NEXT_PUBLIC_BUILDBASE_ENVIRONMENT,
    appUrl: process.env.NEXT_PUBLIC_APP_URL,
  };
  const build = (environment: string, appUrl: string) => {
    process.env.NEXT_PUBLIC_BUILDBASE_ENVIRONMENT = environment;
    process.env.NEXT_PUBLIC_APP_URL = appUrl;
  };
  try {
    const on = { SELLING: 'on', SELLING_SKIP_AGREEMENTS: 'on' };
    build('devenvir', 'https://app-dev.example.com');
    assert.equal(agreementsSkipped(on), true);
    // Off unless the secret says exactly "on".
    assert.equal(agreementsSkipped({ SELLING: 'on' }), false);
    assert.equal(
      agreementsSkipped({ ...on, SELLING_SKIP_AGREEMENTS: 'yes' }),
      false
    );
    // Production's Buildbase environment, or production's address: never.
    build('', 'https://app-dev.example.com');
    assert.equal(agreementsSkipped(on), false);
    build('devenvir', 'https://app.levuche.com/');
    assert.equal(agreementsSkipped(on), false);
    build('devenvir', '');
    assert.equal(agreementsSkipped(on), false);
  } finally {
    for (const [name, value] of [
      ['NEXT_PUBLIC_BUILDBASE_ENVIRONMENT', saved.environment],
      ['NEXT_PUBLIC_APP_URL', saved.appUrl],
    ] as const)
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
  }
});
