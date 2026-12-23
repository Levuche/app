// Mark shipped (#401): what the order sheet's form sends to Buildbase.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  OTHER_CARRIER,
  type ParcelForm,
  parcelOf,
  shippable,
} from './parcel.ts';

const form = (over: Partial<ParcelForm> = {}): ParcelForm => ({
  carrier: 'USPS',
  name: '',
  page: '',
  number: ' 9400 ',
  units: null,
  left: 1,
  lineKey: '1',
  confirmAddress: false,
  ...over,
});

test('a known carrier sends its name and number, and Buildbase makes the tracking page', () => {
  assert.deepEqual(parcelOf(form()), {
    problems: [],
    input: {
      provider: 'manual',
      carrier: 'USPS',
      trackingNumber: '9400',
      trackingUrl: null,
    },
  });
  // A name or page typed for another carrier, then left, isn't sent.
  assert.equal(
    parcelOf(form({ name: 'Bikes', page: 'https://a.example' })).input
      .trackingUrl,
    null
  );
});

test('nothing but Mark shipped is needed, and a made-up carrier is left out', () => {
  const { input, problems } = parcelOf(form({ carrier: '', number: '' }));
  assert.deepEqual(problems, []);
  assert.equal(input.carrier, null);
  assert.equal(input.trackingNumber, null);
  assert.equal(parcelOf(form({ carrier: 'nope' })).input.carrier, null);
});

test('another carrier gives its own name and an https page', () => {
  const other = (page: string) =>
    parcelOf(form({ carrier: OTHER_CARRIER, name: ' Bike post ', page }));
  assert.equal(other('').input.carrier, 'Bike post');
  assert.deepEqual(other('').problems, []);
  assert.equal(
    other(' https://bikes.example/1 ').input.trackingUrl,
    'https://bikes.example/1'
  );
  for (const page of [
    'http://bikes.example',
    'bikes.example',
    'javascript:alert(1)',
    'https://a:b@bikes.example',
  ])
    assert.deepEqual(other(page).problems, ['page'], page);
});

test('part of an order goes in a parcel, never more than is left', () => {
  const some = (units: string) => parcelOf(form({ units, left: 3 }));
  assert.deepEqual(some('2').input.lines, [{ lineKey: '1', quantity: 2 }]);
  assert.deepEqual(some('3').problems, []);
  for (const units of ['0', '4', '1.5', '', 'two', '-1'])
    assert.deepEqual(some(units).problems, ['units'], units);
  assert.equal(parcelOf(form()).input.lines, undefined);
});

test('a held address is confirmed only when the creator ticked it', () => {
  assert.equal('confirmAddress' in parcelOf(form()).input, false);
  assert.equal(
    parcelOf(form({ confirmAddress: true })).input.confirmAddress,
    true
  );
});

test('the order as Buildbase reads whether it may ship', () => {
  const line = {
    key: '1',
    title: 'Test shirt',
    variant: null,
    typeKey: 'physical',
    quantity: 2,
    total: 4200,
    refunded: 0,
    ships: true,
    options: [],
  };
  assert.deepEqual(
    shippable(
      { standing: 'partly-refunded', lines: [line] },
      { pickup: false, refused: false },
      []
    ),
    {
      paymentStatus: 'partially_refunded',
      lines: [{ lineKey: '1', quantity: 2, ships: true }],
      shipments: [],
      shippingRate: { pickup: false },
      shippingRefused: false,
    }
  );
  assert.equal(
    shippable(
      { standing: 'disputed', lines: [line] },
      { pickup: false, refused: false },
      []
    ).paymentStatus,
    'disputed'
  );
});
