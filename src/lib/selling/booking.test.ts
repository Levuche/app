// A booked call on the order page (#371): Buildbase's booking and refusals.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BUYER_SELLING_WORDS } from '../selling-copy.ts';
import {
  type CallNote,
  changeRefusal,
  orderChangePath,
  readOrderCall,
} from './booking.ts';

const NOW = Date.parse('2027-03-10T12:00:00Z');
const BOOKING = {
  start: '2027-03-11T09:00:00Z',
  end: '2027-03-11T09:30:00Z',
  timeZone: 'Europe/London',
  status: 'confirmed',
  seats: 2,
  rescheduled: 1,
  actions: { cancel: true, reschedule: false, refund: 'full' },
};

test('a booking reads with what its buyer may do, and nothing more', () => {
  assert.deepEqual(readOrderCall(BOOKING, NOW), {
    status: 'confirmed',
    start: '2027-03-11T09:00:00.000Z',
    end: '2027-03-11T09:30:00.000Z',
    timeZone: 'Europe/London',
    places: 2,
    moved: true,
    over: false,
    joinUrl: null,
    canCancel: true,
    canMove: false,
    refund: 'full',
  });
  // An order's own line says nothing a buyer may do: nothing is offered.
  const { start, end, timeZone, status } = BOOKING;
  const line = readOrderCall({ start, end, timeZone, status }, NOW);
  assert.equal(line?.canCancel, false);
  assert.equal(line?.canMove, false);
  assert.equal(
    readOrderCall(BOOKING, Date.parse('2027-03-11T09:30:00Z'))?.over,
    true
  );
  for (const wrong of [
    null,
    [],
    { ...BOOKING, start: 'soon' },
    { ...BOOKING, end: BOOKING.start },
    { ...BOOKING, timeZone: 'Mars/Base' },
    { ...BOOKING, status: 'odd' },
  ])
    assert.equal(readOrderCall(wrong, NOW), null);
});

test('only an https meeting link is one to join', () => {
  const joinOf = (url: unknown) =>
    readOrderCall({ ...BOOKING, meeting: { url } }, NOW)?.joinUrl;
  assert.equal(joinOf('https://meet.example/x'), 'https://meet.example/x');
  for (const wrong of ['http://meet.example', 'javascript:alert(1)', '', 7])
    assert.equal(joinOf(wrong), null);
});

test('every refusal Buildbase documents has its own answer', () => {
  const because = (code: string) =>
    changeRefusal('BOOKING_CHANGE_REFUSED', [{ code }]);
  assert.equal(because('cancel_window_closed'), 'cancel-closed');
  assert.equal(because('cancel_not_allowed'), 'cancel-closed');
  assert.equal(because('reschedule_window_closed'), 'move-closed');
  assert.equal(because('reschedule_not_allowed'), 'move-closed');
  assert.equal(because('reschedule_limit'), 'move-limit');
  assert.equal(because('reschedule_into_cancel_window'), 'too-soon');
  assert.equal(because('booking_past'), 'started');
  assert.equal(because('booking_not_active'), 'not-active');
  assert.equal(because('slot_too_soon'), 'slot-taken');
  assert.equal(because('something_new'), 'failed');
  assert.equal(because('constructor'), 'failed');
  assert.equal(changeRefusal('SLOT_UNAVAILABLE'), 'slot-taken');
  assert.equal(changeRefusal('ORDER_STATE_CONFLICT'), 'changed');
  assert.equal(changeRefusal('GUEST_CHECKOUT_LIMITED'), 'failed');
  assert.equal(changeRefusal(null), 'failed');
});

test('each note names the seller to ask, and no rule by its code', () => {
  const { note } = BUYER_SELLING_WORDS.order.call;
  for (const key of Object.keys(note) as CallNote[]) {
    const words = note[key]('Sam');
    assert.match(words, /\.$/);
    assert.doesNotMatch(words, /window|limit|refused/i);
  }
});

test('the order’s pages keep its token in their own address', () => {
  const link = { orderId: 'a'.repeat(24), token: 'made-up-token' };
  assert.equal(
    orderChangePath('/sam/order', link, 'move', 'Asia/Kolkata'),
    `/sam/order/move?order=${link.orderId}&token=made-up-token&tz=Asia%2FKolkata`
  );
  assert.equal(
    orderChangePath('/order', link, null),
    `/order?order=${link.orderId}&token=made-up-token`
  );
});
