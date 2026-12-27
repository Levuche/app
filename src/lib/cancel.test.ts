// Cancelling something bought from Levuche within 14 days: what a page
// holds, when it was paid and how long it can be cancelled. Run with
// `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { IAddOnOffer } from '@buildbase/sdk';
import {
  afterRefund,
  CANCEL_WORDS,
  canCancel,
  lastDay,
  payBackBy,
  purchaseName,
  purchasesHeld,
  writtenAt,
} from './cancel.ts';

const NOW = new Date('2026-12-27T10:00:00.000Z');

/** A Buildbase id written at `iso`, made up. */
const idAt = (iso: string, end = '0000000000000001') =>
  Math.floor(Date.parse(iso) / 1000).toString(16) + end;

const offer = (
  slug: string,
  features: string[],
  held: Record<string, unknown>[]
) =>
  ({
    slug,
    name: slug,
    items: features.map((itemSlug) => ({
      itemSlug,
      itemKind: 'feature',
      quantityPerUnit: 1,
      mode: 'add',
    })),
    held: held.map((row) => ({ status: 'active', ...row })),
  }) as unknown as IAddOnOffer;

test('an id says when its grant was written, and another shape says nothing', () => {
  const at = '2026-12-20T08:30:15.000Z';
  assert.equal(writtenAt(idAt(at)), Date.parse(at));
  assert.equal(writtenAt('grant-levuche-page'), null);
  assert.equal(writtenAt(''), null);
});

test('what a page holds is listed with its name and when it was paid, the last first', () => {
  const page = idAt('2026-12-15T09:00:00.000Z');
  const pack = idAt('2026-12-26T09:00:00.000Z');
  const list = purchasesHeld(
    [
      offer('levuche-page', ['site'], [{ id: page, purchaseId: 'p1' }]),
      offer('pack-media', ['pack-media'], [{ id: pack, purchaseId: 'p2' }]),
      offer('pack-feeds', ['pack-feeds'], []),
      // Nothing Levuche sells for a page.
      offer('other', ['something-else'], [{ id: pack }]),
    ],
    NOW
  );
  assert.deepEqual(
    list.map(({ grantId, feature, paidAt }) => [grantId, feature, paidAt]),
    [
      [pack, 'pack-media', '2026-12-26T09:00:00.000Z'],
      [page, 'site', '2026-12-15T09:00:00.000Z'],
    ]
  );
  assert.equal(list[1].name, 'Your page');
  assert.match(list[1].after, /goes offline/);
});

test('one purchase with several grants is one, by its first grant', () => {
  const first = idAt('2026-12-26T09:00:00.000Z', '0000000000000001');
  const second = idAt('2026-12-26T09:00:00.000Z', '0000000000000002');
  const both = [
    { id: second, purchaseId: 'p1' },
    { id: first, purchaseId: 'p1' },
  ];
  const [one, ...rest] = purchasesHeld(
    [offer('page-and-pages', ['pages', 'site'], both)],
    NOW
  );
  assert.equal(rest.length, 0);
  assert.equal(one.grantId, first);
  assert.equal(one.feature, 'site');
  assert.equal(one.name, 'Your page, with several pages');
});

test('a payment still going through, or a grant that ended, is not listed', () => {
  const id = idAt('2026-12-26T09:00:00.000Z');
  for (const status of ['pending', 'expired', 'revoked'])
    assert.deepEqual(
      purchasesHeld([offer('p', ['site'], [{ id, status }])], NOW),
      []
    );
});

test('a year bought early counts from paying, not from when it starts', () => {
  const now = idAt('2026-01-10T09:00:00.000Z');
  const next = idAt('2026-12-26T09:00:00.000Z');
  const list = purchasesHeld(
    [
      offer(
        'own-domain',
        ['domain'],
        [
          { id: now, purchaseId: 'p1', startsAt: '2026-01-10T09:00:00.000Z' },
          { id: next, purchaseId: 'p2', startsAt: '2027-01-10T09:00:00.000Z' },
        ]
      ),
    ],
    NOW
  );
  assert.deepEqual(
    list.map((one) => one.paidAt),
    ['2026-12-26T09:00:00.000Z', '2026-01-10T09:00:00.000Z']
  );
  // Cancelling one year leaves the other.
  assert.match(list[0].after, /other year/);
});

test('without a readable id the start says when, and a later start says nothing', () => {
  const paid = (startsAt: string | null) =>
    purchasesHeld([offer('p', ['site'], [{ id: 'g1', startsAt }])], NOW)[0]
      .paidAt;
  assert.equal(paid('2026-12-20T09:00:00.000Z'), '2026-12-20T09:00:00.000Z');
  assert.equal(paid('2027-06-01T09:00:00.000Z'), null);
  assert.equal(paid('not a date'), null);
  assert.equal(paid(null), null);
});

test('it can be cancelled until its 14th day has ended everywhere', () => {
  const paid = '2026-12-01T23:30:00.000Z';
  assert.equal(lastDay(paid), '15 December 2026');
  assert.equal(canCancel(paid, new Date('2026-12-15T23:59:00Z')), true);
  // Still the 15th in the last time zone.
  assert.equal(canCancel(paid, new Date('2026-12-16T11:59:00Z')), true);
  assert.equal(canCancel(paid, new Date('2026-12-16T12:00:00Z')), false);
  // Not known: it can, and the team checks.
  assert.equal(canCancel(null, NOW), true);
});

test('the money is due back in working days, past a weekend', () => {
  // Asked on a Sunday, then on a Friday.
  assert.equal(
    payBackBy('2026-12-27T10:00:00.000Z').slice(0, 10),
    '2027-01-01'
  );
  assert.equal(
    payBackBy('2026-12-18T10:00:00.000Z').slice(0, 10),
    '2026-12-25'
  );
});

test('everything Levuche sells has a name and says what stops', () => {
  for (const feature of [
    'site',
    'pages',
    'domain',
    'no-badge',
    'pack-growth',
  ]) {
    assert.notEqual(purchaseName(feature), 'An extra');
    assert.ok(afterRefund(feature).length > 20);
  }
});

test('the two buttons carry the words the EU rules ask for', () => {
  assert.equal(CANCEL_WORDS.button, 'Withdraw from contract here');
  assert.equal(CANCEL_WORDS.confirm, 'Confirm withdrawal');
});
