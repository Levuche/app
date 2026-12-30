// Levuche's fee schedule for levuche.com/fees (#250). Every rule, estimate
// and amount here is MADE UP. Run with `npm test`.
import '../../test/load-ui.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';

const {
  SCHEDULE_EXAMPLES,
  SCHEDULE_STRIPE_ESTIMATE,
  feeRuleConfig,
  feeSchedule,
  loadFeeSettings,
} = await import('./fee-schedule.ts');

const EXAMPLES = { currency: 'usd', amountsMinor: [1234, 5678] };
const RULE = { percentBps: 400, fixed: [], minimum: [], maximum: [] };
const ESTIMATE = { percentBps: 300, fixedMinor: 25, currency: 'usd' };

test('the schedule has the shape levuche.com/fees reads', () => {
  const rule = {
    ...RULE,
    fixed: [{ currency: 'usd', amount: 11 }],
    minimum: [
      { currency: 'eur', amount: 99 },
      { currency: 'usd', amount: 22 },
    ],
  };
  assert.deepEqual(feeSchedule(rule, ESTIMATE, EXAMPLES), {
    currency: 'USD',
    rule: { percentBps: 400, fixedMinor: 11, minimumMinor: 22 },
    stripeEstimate: { percentBps: 300, fixedMinor: 25 },
    examples: [1234, 5678],
  });
});

test('the yearly limit goes with it, in the same currency only', () => {
  const limited = (currency: string) =>
    feeSchedule(RULE, ESTIMATE, EXAMPLES, { currency, amount: 7000 });
  assert.equal(limited('usd')?.yearlyLimitMinor, 7000);
  assert.ok(!('yearlyLimitMinor' in limited('eur')!));
  assert.ok(!('yearlyLimitMinor' in feeSchedule(RULE, ESTIMATE, EXAMPLES)!));
});

test('Buildbase saying "no fee" is a schedule with no fee', () => {
  assert.deepEqual(feeSchedule(null, ESTIMATE, EXAMPLES)?.rule, {
    percentBps: 0,
    fixedMinor: 0,
    minimumMinor: 0,
  });
});

test('no schedule when a part is missing or would show a wrong fee', () => {
  assert.equal(feeSchedule(undefined, ESTIMATE, EXAMPLES), null);
  assert.equal(feeSchedule(RULE, null, EXAMPLES), null);
  assert.equal(feeSchedule(RULE, ESTIMATE, null), null);
  const capped = { ...RULE, maximum: [{ currency: 'usd', amount: 50 }] };
  assert.equal(feeSchedule(capped, ESTIMATE, EXAMPLES), null);
  const elsewhere = { ...ESTIMATE, currency: 'eur' };
  assert.equal(feeSchedule(RULE, elsewhere, EXAMPLES), null);
});

test('the rule is read with the org key; a refusal is none', async () => {
  const config = { serverUrl: 'https://bb.example', token: 'org:not-a-key' };
  const sent: { url: string; init?: RequestInit }[] = [];
  const answer = (status: number, body: unknown) =>
    (async (url: string, init?: RequestInit) => {
      sent.push({ url, init });
      return Response.json(body, { status });
    }) as typeof fetch;

  assert.deepEqual(
    await loadFeeSettings(config, answer(200, { open: true, feeRule: RULE })),
    { rule: RULE, limit: null }
  );
  assert.equal(
    sent[0].url,
    'https://bb.example/api/v1/server/commerce/settings'
  );
  assert.equal(
    (sent[0].init?.headers as Record<string, string>).Authorization,
    'Bearer org:not-a-key'
  );
  assert.deepEqual(
    await loadFeeSettings(
      config,
      answer(200, {
        feeRule: null,
        feeYearlyLimit: { currency: 'usd', amount: 7000 },
      })
    ),
    { rule: null, limit: { currency: 'usd', amount: 7000 } }
  );
  assert.equal(
    await loadFeeSettings(config, answer(401, 'Unauthorized')),
    undefined
  );
  assert.equal(
    await loadFeeSettings(config, answer(200, { feeRule: 'x' })),
    undefined
  );
  assert.equal(await loadFeeSettings(config, answer(200, {})), undefined);
  assert.equal(await loadFeeSettings(null, answer(200, {})), undefined);
});

test('the org key comes from BUILDBASE_API_TOKEN', () => {
  assert.equal(feeRuleConfig({}), null);
  assert.equal(feeRuleConfig({ BUILDBASE_API_TOKEN: 'no-colon' }), null);
  assert.deepEqual(
    feeRuleConfig({ BUILDBASE_API_TOKEN: ' org:key ' }, 'https://bb/'),
    { serverUrl: 'https://bb', token: 'org:key' }
  );
});

test('the prices and estimate kept in code make a schedule', () => {
  const schedule = feeSchedule(
    RULE,
    SCHEDULE_STRIPE_ESTIMATE,
    SCHEDULE_EXAMPLES
  );
  assert.equal(schedule?.currency, 'USD');
  assert.deepEqual(schedule?.examples, SCHEDULE_EXAMPLES.amountsMinor);
});
