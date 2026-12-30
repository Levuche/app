// A new Seller terms or fee version (#198): the Home card and its sheet,
// Agree once per page, and the terms-stale publish check either side of
// the version's date (an injected clock). Pure, so no database. Every
// rule, amount, version and id here is MADE UP. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../../test/load-ui.ts';
import { clear, draftOf, sellingBlock } from '../../test/selling-gates.ts';
import type { SellerTermsVersion } from './decisions.ts';
import type { RecordActor } from './records.ts';
import type { TermsChangeCard, TermsChangeInput } from './terms-change.ts';

const { termsChangeCard } = await import('./terms-change.ts');
const { agreeToTerms } = await import('./agree.ts');
const { pageTermsCurrent, cardCurrent, nextTermsToAgree, versionInEffect } =
  await import('./current.ts');
const { sellingGates } = await import('./gates.ts');
const { feeRuleHash, feeRuleText, readFeeRule, readStripeEstimate } =
  await import('./fees.ts');
const { AgentRefused } = await import('./records.ts');
const { CREATOR_SELLING_WORDS } = await import('../selling-copy.ts');
const { formatPrice } = await import('../billing.ts');
const { termsVersionProblems, FEE_RISE_NOTICE_DAYS, SELLER_TERMS_VERSIONS } =
  await import('./decisions.ts');

const words = CREATOR_SELLING_WORDS.termsChange;

/** MADE UP rules, before and after a fee rise: not Levuche's fee. */
const OLD_RULE = readFeeRule({ percentBps: 500 });
const NEW_RULE = readFeeRule({ percentBps: 900 });
const OLD_HASH = await feeRuleHash(OLD_RULE);
const NEW_HASH = await feeRuleHash(NEW_RULE);
/** MADE UP: Stripe's estimate with no fixed part, so any currency works. */
const ESTIMATE = readStripeEstimate(
  JSON.stringify({ percentBps: 300, fixedMinor: 0, currency: 'usd' })
);
/** MADE UP: one section on sale in the live version. */
const SALE = {
  blockId: 'b1',
  section: 'Featured product',
  amount: 2000,
  currency: 'usd',
};

const hash = (c: string) => c.repeat(64);
const V1: SellerTermsVersion = {
  version: 'made-up-1',
  effectiveAt: '2026-11-01T00:00:00.000Z',
  announcedAt: '2026-10-01T00:00:00.000Z',
  textHash: hash('1'),
  changes: ['seller-terms'],
  feeRuleHash: OLD_HASH,
};
const V2: SellerTermsVersion = {
  version: 'made-up-2',
  effectiveAt: '2027-02-01T00:00:00.000Z',
  announcedAt: '2026-12-01T00:00:00.000Z',
  textHash: hash('2'),
  changes: ['fee-rise', 'seller-terms'],
  feeRuleHash: NEW_HASH,
};
const VERSIONS = [V1, V2];
const BEFORE = new Date('2026-12-15T00:00:00.000Z');
const AFTER = new Date('2027-02-02T00:00:00.000Z');
const DATE = '1 Feb 2027';

/** The page agreed to V1, with the old rule shown. */
const AGREED_V1 = {
  version: V1.version,
  textHash: V1.textHash,
  feeRuleHash: OLD_HASH,
  feeRule: feeRuleText(OLD_RULE),
};

const input = (over: Partial<TermsChangeInput> = {}): TermsChangeInput => ({
  acceptances: [AGREED_V1],
  versions: VERSIONS,
  now: BEFORE,
  live: { rule: NEW_RULE, hash: NEW_HASH },
  estimate: ESTIMATE,
  sales: [SALE],
  ...over,
});

/** "You get about" for the made-up sale under a rule, worked by hand. */
const net = (feeBps: number) =>
  formatPrice({
    amount: SALE.amount - (SALE.amount * feeBps) / 10_000 - 60,
    currency: 'usd',
  });

test('the card: "Seller terms change on [date]", the fee rise notice, and each live section’s net before and after', () => {
  const card = termsChangeCard(input());
  assert.ok(card);
  assert.equal(card.version, V2.version);
  assert.equal(card.inEffect, false);
  assert.equal(words.title(card.date), `Seller terms change on ${DATE}`);
  assert.equal(words.sheetTitle(card.date), `What’s changing on ${DATE}`);
  assert.equal(card.feeRise, true);
  assert.equal(
    words.feeRise(card.date),
    `From ${DATE}, selling on this page means you agree to the new terms.`
  );
  assert.deepEqual(card.changes, ['fee-rise', 'seller-terms']);
  assert.deepEqual(card.sections, [
    {
      blockId: 'b1',
      section: 'Featured product',
      line: `You get about ${net(500)}, from ${DATE} ${net(900)}`,
    },
  ]);
  // Agree keeps the rule behind the "after" amounts.
  assert.deepEqual(card.fee, { hash: NEW_HASH, rule: feeRuleText(NEW_RULE) });
  assert.equal(card.ready, true);
});

test('after the date the card stays until Agree, and says changes wait', () => {
  const card = termsChangeCard(input({ now: AFTER }));
  assert.ok(card);
  assert.equal(card.inEffect, true);
  assert.equal(
    words.titleChanged(card.date),
    `Seller terms changed on ${DATE}`
  );
  assert.match(words.changesWait, /stay on sale/);
});

test('once agreed for the page, there’s no card, before or after the date', () => {
  const agreedV2 = {
    version: V2.version,
    textHash: V2.textHash,
    feeRuleHash: NEW_HASH,
    feeRule: feeRuleText(NEW_RULE),
  };
  for (const now of [BEFORE, AFTER])
    assert.equal(
      termsChangeCard(input({ acceptances: [AGREED_V1, agreedV2], now })),
      null
    );
  // A page that never agreed to anything is Start selling's to ask.
  assert.equal(termsChangeCard(input({ acceptances: [] })), null);
});

test('the new fee not read yet: today’s amount, no Agree until it can be shown', () => {
  // Buildbase still holds the old rule.
  const card = termsChangeCard(
    input({ live: { rule: OLD_RULE, hash: OLD_HASH } })
  );
  assert.ok(card);
  assert.equal(card.fee, null);
  assert.equal(card.ready, false);
  assert.deepEqual(card.sections?.[0].line, words.netLater(net(500)));
  // Buildbase not answering, nothing kept: no amounts at all.
  const blind = termsChangeCard(
    input({
      live: null,
      acceptances: [{ ...AGREED_V1, feeRule: null, feeRuleHash: null }],
    })
  );
  assert.ok(blind);
  assert.equal(blind.sections, null);
  assert.equal(blind.ready, false);
  // No Stripe estimate: no made-up amount either.
  assert.equal(termsChangeCard(input({ estimate: null }))?.sections, null);
});

test('a version that keeps the fee shows the same amount after, and can be agreed', () => {
  const v3: SellerTermsVersion = {
    ...V2,
    changes: ['creator-rules'],
    feeRuleHash: undefined,
  };
  const card = termsChangeCard(
    input({ versions: [V1, v3], live: { rule: OLD_RULE, hash: OLD_HASH } })
  );
  assert.ok(card);
  assert.equal(card.feeRise, false);
  assert.equal(card.ready, true);
  assert.deepEqual(card.sections?.[0].line, words.netSame(net(500)));
  assert.deepEqual(card.fee, { hash: OLD_HASH, rule: feeRuleText(OLD_RULE) });
});

test('terms-stale: clear before the date with V1 agreed, held after it until Agree, and no sale card goes stale', () => {
  const draft = draftOf(sellingBlock());
  const gatesAt = (
    acceptances: { version: string; textHash: string }[],
    now: Date
  ) => {
    const context = clear();
    context.terms = pageTermsCurrent(acceptances, VERSIONS, now);
    const check = sellingGates(draft, context);
    assert.equal(check.state, 'checked');
    return check.state === 'checked' ? check : null;
  };
  // Before the date: nothing to fix, the section goes on sale.
  const early = gatesAt([AGREED_V1], BEFORE);
  assert.deepEqual(early?.gates, []);
  assert.equal(early?.sales.length, 1);
  // After it: only terms-stale, once for the page; the sale card holds.
  const late = gatesAt([AGREED_V1], AFTER);
  assert.deepEqual(
    late?.gates.map((gate) => [gate.code, gate.blockId]),
    [['terms-stale', null]]
  );
  // Agree (late or early) clears it at once.
  const agreed = [AGREED_V1, { version: V2.version, textHash: V2.textHash }];
  assert.deepEqual(gatesAt(agreed, AFTER)?.gates, []);
  assert.deepEqual(gatesAt(agreed, BEFORE)?.gates, []);
  // The section's Put on sale press holds through every terms and fee
  // version: cardCurrent never looks at either.
  const pressed = clear().confirmations.b1;
  assert.equal(
    cardCurrent(
      {
        ...pressed,
        termsVersion: V1.version,
        feeRuleHash: OLD_HASH,
      } as typeof pressed,
      {
        ...pressed,
        termsVersion: V2.version,
        feeRuleHash: NEW_HASH,
      } as typeof pressed
    ),
    true
  );
});

const person: RecordActor = { userId: 'u1', via: 'dashboard' };
const agent: RecordActor = { userId: 'u1', via: 'agent' };

function agreeWith(
  card: TermsChangeCard | null,
  actor = person,
  archive = true
) {
  const recorded: unknown[] = [];
  const kept: unknown[] = [];
  return {
    recorded,
    kept,
    run: (given: { version: string; textHash: string; feeRuleHash: string }) =>
      agreeToTerms({
        actor,
        card: async () => card,
        given,
        country: 'GB',
        record: async (one) => {
          recorded.push(one);
          return 'consent-1';
        },
        keep: async (entries) => {
          kept.push(...entries);
          return archive;
        },
      }),
  };
}

test('Agree records one consent for the page, with the version, text and fee shown', async () => {
  const card = termsChangeCard(input());
  assert.ok(card);
  const { recorded, run } = agreeWith(card);
  assert.equal(
    await run({
      version: V2.version,
      textHash: V2.textHash,
      feeRuleHash: NEW_HASH,
    }),
    'terms-agreed'
  );
  assert.deepEqual(recorded, [
    {
      kind: 'seller-terms',
      version: V2.version,
      textHash: V2.textHash,
      country: 'GB',
      fee: { hash: NEW_HASH, rule: feeRuleText(NEW_RULE) },
    },
  ]);
});

test('Agree keeps the fee rule in the archive first, and records nothing when it can’t (#1550)', async () => {
  const card = termsChangeCard(input());
  assert.ok(card);
  const given = {
    version: V2.version,
    textHash: V2.textHash,
    feeRuleHash: NEW_HASH,
  };
  const { kept, run } = agreeWith(card);
  assert.equal(await run(given), 'terms-agreed');
  assert.deepEqual(kept, [
    {
      kind: 'fee-rule',
      slug: 'fee-rule',
      version: NEW_HASH,
      text: feeRuleText(NEW_RULE),
      hash: NEW_HASH,
    },
  ]);
  const refused = agreeWith(card, person, false);
  assert.equal(await refused.run(given), 'terms-failed');
  assert.deepEqual(refused.recorded, []);
});

test('Agree records nothing when what was shown has moved, or the fee isn’t known', async () => {
  const card = termsChangeCard(input());
  assert.ok(card);
  for (const given of [
    { version: V1.version, textHash: V2.textHash, feeRuleHash: NEW_HASH },
    { version: V2.version, textHash: hash('3'), feeRuleHash: NEW_HASH },
    // The fee changed in Buildbase while the sheet was open.
    { version: V2.version, textHash: V2.textHash, feeRuleHash: OLD_HASH },
  ]) {
    const { recorded, run } = agreeWith(card);
    assert.equal(await run(given), 'terms-changed');
    assert.deepEqual(recorded, []);
  }
  const unready = termsChangeCard(
    input({ live: { rule: OLD_RULE, hash: OLD_HASH } })
  );
  const { recorded, run } = agreeWith(unready);
  assert.equal(
    await run({ version: V2.version, textHash: V2.textHash, feeRuleHash: '' }),
    'terms-changed'
  );
  assert.deepEqual(recorded, []);
  // Nothing to agree to any more.
  assert.equal(
    await agreeWith(null).run({
      version: V2.version,
      textHash: V2.textHash,
      feeRuleHash: NEW_HASH,
    }),
    'terms-changed'
  );
});

test('an agent can’t agree, even with the right version: 403 before anything is read', async () => {
  let read = false;
  await assert.rejects(
    agreeToTerms({
      actor: agent,
      card: async () => {
        read = true;
        return termsChangeCard(input());
      },
      given: {
        version: V2.version,
        textHash: V2.textHash,
        feeRuleHash: NEW_HASH,
      },
      country: null,
      record: async () => {
        throw new Error('never recorded');
      },
      keep: async () => {
        throw new Error('never kept');
      },
    }),
    (error: unknown) =>
      error instanceof AgentRefused &&
      (error as { status: number }).status === 403
  );
  assert.equal(read, false);
});

test('a fee rise needs its notice; the published list has no problem', () => {
  assert.equal(FEE_RISE_NOTICE_DAYS, 30);
  assert.deepEqual(termsVersionProblems(VERSIONS), []);
  assert.deepEqual(termsVersionProblems(SELLER_TERMS_VERSIONS), []);
  const short = { ...V2, announcedAt: '2027-01-15T00:00:00.000Z' };
  assert.deepEqual(termsVersionProblems([V1, short]), [
    `${V2.version}: a fee rise needs 30 days' notice`,
  ]);
  // A fee cut can take effect at once; a fee change names its rule.
  assert.deepEqual(
    termsVersionProblems([{ ...short, changes: ['fee-cut'] }]),
    []
  );
  assert.deepEqual(termsVersionProblems([{ ...V2, feeRuleHash: undefined }]), [
    `${V2.version}: a fee change names its feeRuleHash`,
  ]);
  assert.ok(termsVersionProblems([{ ...V1, changes: ['new-fees'] }]).length);
  assert.ok(termsVersionProblems([V1, V1]).length);
  assert.deepEqual(termsVersionProblems('a list'), ['not a list']);
});

test('the published list puts each Seller terms version in effect from its day', () => {
  // levuche.com's hashes (website content/legal-versions.json).
  const days = [
    {
      last: '2026-12-10T23:59:59.000Z',
      first: '2026-12-11T00:00:00.000Z',
      before: undefined,
      version: '1.1',
      textHash:
        '711032794bc5f41a995737f264c95201b1f5bd2d3b781e0da3744a4c79f68562',
    },
    {
      last: '2026-12-23T23:59:59.000Z',
      first: '2026-12-24T00:00:00.000Z',
      before: '1.1',
      version: '1.2',
      textHash:
        '690ac29df534ea02f15d005d41a73fcf1d860db9629dff3ddf08a01bc57c7be0',
    },
    {
      last: '2026-12-25T23:59:59.000Z',
      first: '2026-12-26T00:00:00.000Z',
      before: '1.2',
      version: '1.3',
      textHash:
        '8479637db786cd6e277816ccd41e9dc9dcea9c654e62c6a47d997019dce92f40',
    },
    {
      last: '2026-12-26T23:59:59.000Z',
      first: '2026-12-27T00:00:00.000Z',
      before: '1.3',
      version: '1.4',
      textHash:
        '22c38d689e7bf509b2261b76f250243a83c96e4903a077af3003bd399003c87e',
    },
    {
      last: '2026-12-29T23:59:59.000Z',
      first: '2026-12-30T00:00:00.000Z',
      before: '1.4',
      version: '1.5',
      textHash:
        'ea94b229b1de6d3d185fd2dca0c5ed3c0731d218baf81cf2386fdaea533f3946',
    },
    {
      last: '2026-12-30T12:59:59.000Z',
      first: '2026-12-30T13:00:00.000Z',
      before: '1.5',
      version: '1.6',
      textHash:
        '45f65ab9bd1b92b00d6b0b39ab9f4c86ea627e0e7fef29eef7e4333684ee812b',
    },
  ];
  for (const day of days) {
    const inEffect = (at: string) =>
      versionInEffect(SELLER_TERMS_VERSIONS, new Date(at));
    assert.equal(inEffect(day.last)?.version, day.before);
    assert.equal(inEffect(day.first)?.version, day.version);
    assert.equal(inEffect(day.first)?.textHash, day.textHash);
  }
});

test('a page that agreed to Seller terms 1.1 is asked for 1.2 from its day', () => {
  const [first, second] = SELLER_TERMS_VERSIONS;
  const now = new Date(second.effectiveAt);
  assert.deepEqual(pageTermsCurrent([first], SELLER_TERMS_VERSIONS, now), {
    current: false,
    reason: 'new-version',
    version: '1.2',
  });
  assert.equal(
    pageTermsCurrent([first, second], SELLER_TERMS_VERSIONS, now).current,
    true
  );
});

test('a page that agreed to 1.2 is asked for 1.3 on its day, and not before', () => {
  const [, second, third] = SELLER_TERMS_VERSIONS;
  const before = new Date('2026-12-25T23:59:59.000Z');
  const day = new Date(third.effectiveAt);
  // Until then levuche.com shows 1.2, so nobody may agree to 1.3 unread.
  assert.equal(nextTermsToAgree([second], SELLER_TERMS_VERSIONS, before), null);
  assert.equal(
    pageTermsCurrent([second], SELLER_TERMS_VERSIONS, before).current,
    true
  );
  assert.deepEqual(nextTermsToAgree([second], SELLER_TERMS_VERSIONS, day), {
    version: third,
    inEffect: true,
  });
});
