import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  type MembershipDraft,
  membershipDraftOf,
  membershipDraftProblems,
  newTier,
  oldYearOf,
  tierIdOf,
  withMembershipDraft,
} from './membership-draft.ts';
import {
  MEMBERS_RESOURCE,
  MEMBERS_THANKS,
  membershipOf,
  membershipText,
  planOf,
  plansOf,
  readMembership,
  readMembersNote,
  readMembershipText,
} from './memberships.ts';

type Fields = Record<string, unknown>;

const ids = () => {
  let n = 0;
  return (prefix: string) => `${prefix}_${++n}`;
};
const draft = (over: Partial<MembershipDraft> = {}): MembershipDraft => ({
  title: 'The club',
  summary: '',
  refundPolicy: '',
  trial: null,
  tiers: [
    { id: null, name: 'Fan', perks: 'A post a week', month: '5', year: '50' },
    { id: null, name: 'Friend', perks: '', month: '12.50', year: '' },
  ],
  welcome: '',
  community: '',
  ...over,
});
const newId = ids();
const save = (content: Fields, given: MembershipDraft, published = false) => {
  const next = withMembershipDraft(content, given, {
    workspaceId: 'ws_1',
    currency: 'usd',
    published,
    newId,
  });
  assert.ok(next, 'the draft saves');
  return { typeKey: 'membership', ...next } as Fields;
};
const sells = (item: Fields) => {
  const terms = readMembership(item);
  assert.ok(terms, 'a page can sell it');
  return terms;
};
const variants = (item: Fields) => item.variants as Fields[];
/** What Buildbase holds an item with axes to (options.ts, items.ts there). */
const holds = (item: Fields) => {
  const all = variants(item);
  const tiers = (item.options as { values: Fields[] }[])[0].values;
  const unique = (values: unknown[]) =>
    assert.equal(new Set(values).size, values.length);
  unique(all.map((one) => one.id));
  // No rank: Buildbase then tells up from down by price.
  for (const one of all) assert.equal('rank' in one, false);
  unique(all.map((one) => Object.values(one.optionValues as object).join('|')));
  unique(all.flatMap((one) => (one.prices as Fields[]).map((p) => p.id)));
  unique(tiers.map((one) => one.id));
  unique(tiers.map((one) => String(one.label).toLowerCase()));
  for (const one of all) {
    const tier = tiers.find(
      (value) => value.id === (one.optionValues as Fields).tier
    );
    assert.ok(tier, 'its tier is on the axis');
    const live = (one.prices as Fields[]).filter((p) => p.retired !== true);
    assert.equal(live.length, tier.retired ? 0 : 1);
  }
};

test('a new membership sells each tier by the month and maybe the year', () => {
  const item = save({}, draft());
  holds(item);
  const terms = sells(item);
  assert.equal(terms.trialDays, 0);
  assert.deepEqual(
    terms.tiers.map((one) => [
      one.name,
      one.perks,
      one.month.amount,
      one.year?.amount,
    ]),
    [
      ['Fan', ['A post a week'], 500, 5000],
      ['Friend', [], 1250, undefined],
    ]
  );
  // No trial is left out: Buildbase refuses a trial of 0 days.
  assert.ok(!JSON.stringify(item).includes('trialDays'));
  assert.deepEqual(item.benefits, [
    {
      id: (item.benefits as Fields[])[0].id,
      kind: 'access',
      resourceType: MEMBERS_RESOURCE,
      resourceId: 'ws_1',
    },
    {
      id: (item.benefits as Fields[])[1].id,
      kind: 'message',
      text: MEMBERS_THANKS,
    },
  ]);
});

test('the form opens on what was saved, and saving it again changes nothing', () => {
  const given = draft({
    trial: '7',
    welcome: 'Hello!',
    community: 'https://chat.example/invite',
    summary: 'Join in',
  });
  const item = save({}, given);
  const opened = membershipDraftOf(item);
  assert.deepEqual(
    { ...opened, tiers: opened.tiers.map((one) => ({ ...one, id: null })) },
    {
      ...given,
      tiers: [
        { ...given.tiers[0], month: '5.00', year: '50.00' },
        given.tiers[1],
      ],
    }
  );
  assert.deepEqual(save(item, opened, true), item);
  assert.equal(sells(item).trialDays, 7);
});

test('a changed price retires the one members pay', () => {
  const item = save({}, draft());
  const was = sells(item).tiers[0].month;
  const opened = membershipDraftOf(item);
  opened.tiers[0].month = '6';
  const next = save(item, opened, true);
  holds(next);
  const now = sells(next).tiers[0].month;
  assert.equal(now.amount, 600);
  assert.equal(now.variantId, was.variantId);
  assert.notEqual(now.priceId, was.priceId);
  const prices = variants(next).find((one) => one.id === was.variantId)!
    .prices as Fields[];
  assert.equal(prices.find((one) => one.id === was.priceId)?.retired, true);
  // Back at the old price, the old one sells again.
  opened.tiers[0].month = '5';
  assert.equal(
    sells(save(next, opened, true)).tiers[0].month.priceId,
    was.priceId
  );
});

test('before it was ever on sale, a changed price just changes', () => {
  const item = save({}, draft());
  const opened = membershipDraftOf(item);
  opened.tiers[0].month = '6';
  const next = save(item, opened);
  assert.ok(!JSON.stringify(next).includes('retired'));
  holds(next);
});

test('a tier that goes stays for its members, and comes back as itself', () => {
  const item = save({}, draft());
  const [fan] = sells(item).tiers;
  const opened = membershipDraftOf(item);
  const gone = save(item, { ...opened, tiers: [opened.tiers[1]] }, true);
  holds(gone);
  assert.deepEqual(
    sells(gone).tiers.map((one) => one.name),
    ['Friend']
  );
  assert.ok(variants(gone).some((one) => one.id === fan.month.variantId));
  const back = save(
    gone,
    {
      ...membershipDraftOf(gone),
      tiers: [
        ...membershipDraftOf(gone).tiers,
        { ...newTier(), name: 'fan', month: '5', year: '50' },
      ],
    },
    true
  );
  holds(back);
  assert.deepEqual(sells(back).tiers[1].month, fan.month);
  assert.equal(sells(back).tiers[1].id, fan.id);
});

test('a tier renamed to one that went keeps both apart', () => {
  const item = save({}, draft());
  const opened = membershipDraftOf(item);
  const gone = save(item, { ...opened, tiers: [opened.tiers[1]] }, true);
  const renamed = membershipDraftOf(gone);
  renamed.tiers[0].name = 'Fan';
  const next = save(gone, renamed, true);
  holds(next);
  assert.equal(sells(next).tiers[0].id, opened.tiers[1].id);
});

test('a tier can stop selling a year and start again', () => {
  const item = save({}, draft());
  const [fan] = sells(item).tiers;
  const opened = membershipDraftOf(item);
  opened.tiers[0].year = '';
  const next = save(item, opened, true);
  holds(next);
  assert.equal(sells(next).tiers[0].year, undefined);
  const old = variants(next).find((one) => one.id === fan.year!.variantId)!;
  assert.equal((old.optionValues as Fields).tier, oldYearOf(fan.id));
  assert.equal(tierIdOf(oldYearOf(fan.id)), fan.id);
  opened.tiers[0].year = '50';
  const again = save(next, opened, true);
  holds(again);
  assert.deepEqual(sells(again).tiers[0].year, fan.year);
});

test('moving a tier changes its place, not what it is', () => {
  const item = save({}, draft());
  const opened = membershipDraftOf(item);
  const next = save(
    item,
    { ...opened, tiers: opened.tiers.toReversed() },
    true
  );
  holds(next);
  assert.deepEqual(
    sells(next).tiers.map((one) => one.id),
    opened.tiers.map((one) => one.id).toReversed()
  );
});

test('what stops a membership being saved', () => {
  const wrong = (over: Partial<MembershipDraft>) =>
    membershipDraftProblems(draft(over), 'usd');
  assert.equal(wrong({}), null);
  assert.equal(wrong({ title: ' ' })?.title, true);
  for (const trial of ['0', '31', 'a week', ''])
    assert.equal(wrong({ trial })?.trial, true, trial);
  for (const community of [
    'chat.example',
    'http://chat.example',
    'javascript:1',
  ])
    assert.equal(wrong({ community })?.community, true, community);
  const tier = { ...newTier(), name: 'Fan', month: '5' };
  assert.deepEqual(
    wrong({ tiers: [tier, { ...tier, name: ' FAN ', month: '0', year: 'x' }] })
      ?.tiers[1],
    { name: 'same', month: true, year: true, perks: false }
  );
  assert.equal(
    wrong({ tiers: [{ ...tier, perks: 'x'.repeat(121) }] })?.tiers[0].perks,
    true
  );
  assert.equal(
    withMembershipDraft({}, draft({ tiers: Array(5).fill(tier) }), {
      workspaceId: 'ws_1',
      currency: 'usd',
      newId,
    }),
    null
  );
});

test('an item a page can’t sell reads as none', () => {
  const item = save({}, draft());
  const broken = (change: (item: Fields) => void) => {
    const copy = structuredClone(item);
    change(copy);
    return readMembership(copy);
  };
  const price = (one: Fields) =>
    (variants(one)[0].prices as Fields[])[0] as Fields;
  assert.ok(broken(() => {}));
  assert.equal(
    broken((one) => (one.typeKey = 'download')),
    null
  );
  assert.equal(
    broken((one) => (one.options = [])),
    null
  );
  assert.equal(
    broken((one) => delete price(one).recurring),
    null
  );
  assert.equal(
    broken((one) => ((price(one).recurring as Fields).interval = 'year')),
    null
  );
  assert.equal(
    broken((one) => ((price(one).recurring as Fields).trialDays = 7)),
    null,
    'one trial for every price'
  );
  assert.equal(
    broken((one) => (price(one).currency = 'eur')),
    null
  );
  assert.equal(
    broken((one) => (price(one).amount = 0)),
    null
  );
});

test('the kept text reads back only as it was written', () => {
  const terms = sells(save({}, draft()));
  const text = membershipText(terms);
  assert.deepEqual(readMembershipText(text), terms);
  assert.equal(readMembershipText(text.replace('500', '0')), null);
  assert.equal(readMembershipText(`${text} `), null);
  assert.equal(readMembershipText('{'), null);
  assert.equal(membershipOf({ typeKey: 'download', membership: text }), null);
  assert.deepEqual(
    membershipOf({ typeKey: 'membership', membership: text }),
    terms
  );
});

test('a buyer’s plan is one of those on sale', () => {
  const terms = sells(save({}, draft()));
  assert.deepEqual(
    plansOf(terms).map((one) => [one.tier.name, one.period, one.amount]),
    [
      ['Fan', 'month', 500],
      ['Fan', 'year', 5000],
      ['Friend', 'month', 1250],
    ]
  );
  const yearly = terms.tiers[0].year!;
  assert.equal(planOf(terms, yearly.variantId)?.period, 'year');
  assert.equal(planOf(terms, 'v_other'), null);
  assert.equal(planOf(terms, undefined), null);
  const one = { ...terms, tiers: [terms.tiers[1]] };
  assert.equal(planOf(one, undefined)?.tier.name, 'Friend');
});

test('the welcome and the invite are one benefit, always there', () => {
  const benefit = (item: Fields) => {
    const all = (item.benefits as Fields[]).filter(
      (one) => one.kind === 'message'
    );
    assert.equal(all.length, 1);
    return all[0];
  };
  const draft = membershipDraftOf(null);
  const tier = { ...draft.tiers[0], name: 'Fan', month: '5' };
  const plain = { ...draft, title: 'The club', tiers: [tier] };
  const first = save({}, plain);
  const { id } = benefit(first);
  assert.equal(membershipDraftOf(first).welcome, '');
  // Added, changed and cleared later: the same benefit, so members who
  // joined before read it too.
  const invite = 'https://chat.example/join';
  const both = save(
    first,
    { ...membershipDraftOf(first), welcome: 'Hi\nyou', community: invite },
    true
  );
  assert.equal(benefit(both).id, id);
  assert.equal(membershipDraftOf(both).welcome, 'Hi\nyou');
  assert.equal(membershipDraftOf(both).community, invite);
  const cleared = save(
    both,
    { ...membershipDraftOf(both), welcome: '', community: '' },
    true
  );
  assert.equal(benefit(cleared).id, id);
  assert.deepEqual(readMembersNote(benefit(cleared).text), {
    welcome: null,
    community: null,
  });
});
