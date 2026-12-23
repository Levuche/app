'use client';

import {
  orderMayShip,
  type SaleView,
  shipmentNextStatuses,
  shipmentTrackingLink,
  type ShipmentView,
  unitsLeftToShip,
  useFulfilSale,
  useSellerShipments,
} from '@buildbase/sdk/react';
import { useState } from 'react';
import { SelectField, TextField } from '@/components/app-ui/field';
import { StatusChip } from '@/components/app-ui/status';
import { useToast } from '@/components/app-ui/toast';
import { CopyAddress } from '@/components/copy-address';
import { DialogActions } from '@/components/sheet';
import { formatPrice } from '@/lib/billing';
import { buttonClasses } from '@/lib/button';
import {
  CARRIERS,
  OTHER_CARRIER,
  parcelOf,
  shippable,
} from '@/lib/selling/parcel';
import type { SaleDetail, SaleShip } from '@/lib/selling/sales';
import { parcelTone } from '@/lib/selling/status-tones';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';

const WORDS = CREATOR_SELLING_WORDS.ordersTable.shipping;
const hint = 'text-lv-text-2 text-app-small m-0';
const link = 'text-lv-link font-semibold underline-offset-4 hover:underline';

/** The moves a creator makes by hand here, of the ones Buildbase allows. */
const MOVES = ['in_transit', 'delivered', 'returned'] as const;
type Move = (typeof MOVES)[number];

/**
 * Sending an order that ships (#401), in its sheet: the address with a copy
 * button, the shipping the buyer picked, Mark shipped with the carrier and
 * tracking, and each parcel with what can happen to it next. Buildbase
 * emails the buyer when it ships and when it arrives.
 *
 * Like Refund, it goes from the browser to Buildbase as the person signed
 * in, and Buildbase checks `workspace:selling:view` on the read and
 * `workspace:selling:manage` on each change. No agent tool or route of ours
 * does it. `canManage` (`sell`) only hides what they couldn't do anyway.
 * The sheet masks all of this from session recordings.
 */
export function OrderShipping({
  workspaceId,
  canManage,
  detail,
  ship,
  onChanged,
}: {
  workspaceId: string;
  canManage: boolean;
  detail: SaleDetail;
  ship: SaleShip;
  onChanged: (sale: SaleView) => void;
}) {
  const toast = useToast();
  const parcels = useSellerShipments(workspaceId, detail.id);
  const collect = useFulfilSale(workspaceId);
  const [adding, setAdding] = useState(false);
  const [returning, setReturning] = useState<string | null>(null);
  const [half, setHalf] = useState(false);
  const [failed, setFailed] = useState(false);

  // A return's way back isn't a parcel to the buyer.
  const sent = parcels.data.filter((one) => one.direction !== 'return');
  const read = !parcels.loading && !parcels.error;
  const order = shippable(detail, ship, parcels.data);
  const mayShip = read && canManage && orderMayShip(order);
  const left = Object.values(unitsLeftToShip(order.lines, parcels.data)).reduce(
    (sum, one) => sum + one,
    0
  );
  const waiting = detail.lines.filter(
    (line) => line.ships && ship.pickup && ship.standing === 'to-ship'
  );
  const busy = parcels.pending || collect.pending;

  const move = async (id: string, status: Move) => {
    setFailed(false);
    const answer = await parcels.setStatus(id, { status });
    if (!answer) return setFailed(true);
    setHalf(false);
    setReturning(null);
    toast.show(WORDS.savedToast);
    onChanged(answer.order);
  };

  const add = async (input: Parameters<typeof parcels.create>[0]) => {
    setFailed(false);
    const made = await parcels.create(input);
    if (!made) return setFailed(true);
    setAdding(false);
    // Buildbase keeps a new parcel as a label until it moves, and tells the
    // buyer then: Mark shipped means it has gone.
    const gone = await parcels.setStatus(made.shipment.id, {
      status: 'in_transit',
    });
    if (gone) toast.show(WORDS.shippedToast);
    else setHalf(true);
    onChanged((gone ?? made).order);
  };

  const collected = async () => {
    setFailed(false);
    let next: SaleView | null = null;
    for (const line of waiting) {
      next = await collect.fulfil(detail.id, line.key);
      if (!next) return setFailed(true);
    }
    if (!next) return;
    toast.show(WORDS.savedToast);
    onChanged(next);
  };

  return (
    <section
      className="flex min-w-0 flex-col gap-3"
      data-order-shipping={ship.standing}
    >
      <h3 className="text-app-body m-0 font-semibold">{WORDS.title}</h3>

      {ship.refused ? (
        <p className="m-0">{WORDS.refused}</p>
      ) : detail.standing === 'disputed' ? (
        <p className="m-0">{WORDS.disputed}</p>
      ) : null}

      <dl className="m-0 grid gap-x-4 gap-y-2 sm:grid-cols-[auto_1fr]">
        {ship.method ? (
          <>
            <dt className="font-semibold">{WORDS.method}</dt>
            <dd className="m-0 [overflow-wrap:anywhere]">
              {WORDS.methodFacts(
                ship.method.name,
                ship.method.amount
                  ? formatPrice({
                      amount: ship.method.amount,
                      currency: detail.currency,
                    })
                  : null
              )}
            </dd>
          </>
        ) : null}
        {ship.pickup ? null : (
          <>
            <dt className="font-semibold">{WORDS.address}</dt>
            <dd className="m-0 flex flex-col items-start gap-2">
              {ship.address.length ? (
                <>
                  <address
                    className="[overflow-wrap:anywhere] whitespace-pre-line not-italic"
                    data-order-address
                  >
                    {ship.address.join('\n')}
                  </address>
                  <CopyAddress
                    address=""
                    url={ship.address.join('\n')}
                    label={WORDS.copyAddress}
                  />
                </>
              ) : (
                WORDS.noAddress
              )}
            </dd>
          </>
        )}
      </dl>

      {ship.pickup ? (
        <p className="m-0">{WORDS.pickup}</p>
      ) : parcels.loading ? (
        <p className={hint} role="status">
          {WORDS.loading}
        </p>
      ) : parcels.error ? (
        <p role="alert" className="m-0 flex flex-wrap items-center gap-3">
          {WORDS.cantLoad}
          <button
            type="button"
            className={buttonClasses('outline')}
            onClick={() => void parcels.refetch()}
          >
            {WORDS.tryAgain}
          </button>
        </p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-3 p-0">
          {sent.map((one, index) => (
            <Parcel
              key={one.id}
              parcel={one}
              number={index + 1}
              canManage={canManage}
              busy={busy}
              returning={returning === one.id}
              onAskReturned={(asking) => setReturning(asking ? one.id : null)}
              onMove={(status) => void move(one.id, status)}
            />
          ))}
        </ul>
      )}

      {half ? (
        <p role="alert" className="m-0">
          {WORDS.half}
        </p>
      ) : failed ? (
        <p role="alert" className="m-0">
          {WORDS.failed}{' '}
          {parcels.actionError || collect.error || WORDS.tryAgain}
        </p>
      ) : null}

      {!canManage ? (
        ship.standing === 'to-ship' ? (
          <p className={hint}>{WORDS.notYours}</p>
        ) : null
      ) : waiting.length ? (
        <button
          type="button"
          disabled={busy}
          onClick={() => void collected()}
          className={buttonClasses('primary', 'self-start')}
          data-order-collected
        >
          {collect.pending ? WORDS.sending : WORDS.collected}
        </button>
      ) : mayShip && adding ? (
        <ParcelForm
          left={left}
          single={order.lines.filter((line) => line.ships).length === 1}
          lineKey={order.lines.find((line) => line.ships)?.lineKey ?? ''}
          held={ship.held}
          busy={busy}
          onCancel={() => setAdding(false)}
          onSend={(input) => void add(input)}
        />
      ) : mayShip ? (
        <button
          type="button"
          disabled={busy}
          onClick={() => setAdding(true)}
          className={buttonClasses(
            sent.length ? 'outline' : 'primary',
            'self-start'
          )}
          data-order-ship-start
        >
          {sent.length ? WORDS.startMore : WORDS.start}
        </button>
      ) : read && !sent.length && detail.standing !== 'disputed' ? (
        ship.refused || ship.pickup ? null : (
          <p className={hint}>{WORDS.closed}</p>
        )
      ) : null}
    </section>
  );
}

/** One parcel: where it is, its tracking, and what can happen next. */
function Parcel({
  parcel,
  number,
  canManage,
  busy,
  returning,
  onAskReturned,
  onMove,
}: {
  parcel: ShipmentView;
  number: number;
  canManage: boolean;
  busy: boolean;
  returning: boolean;
  onAskReturned: (asking: boolean) => void;
  onMove: (status: Move) => void;
}) {
  const next = canManage ? shipmentNextStatuses(parcel) : [];
  const href = shipmentTrackingLink(parcel);
  const units = parcel.lines.reduce((sum, line) => sum + line.quantity, 0);
  return (
    <li
      className="border-lv-line rounded-app-md flex flex-col gap-2 border p-3"
      data-order-parcel={parcel.status}
    >
      <span className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold">
          {WORDS.parcel(number)}, {WORDS.units(units)}
        </span>
        <StatusChip tone={parcelTone(parcel.status)}>
          {WORDS.status[parcel.status]}
        </StatusChip>
      </span>
      {parcel.carrier || parcel.trackingNumber ? (
        <span className="[overflow-wrap:anywhere]">
          {[parcel.carrier, parcel.trackingNumber].filter(Boolean).join(', ')}
        </span>
      ) : null}
      {href ? (
        <a
          className={`${link} self-start`}
          href={href}
          target="_blank"
          rel="noopener noreferrer"
        >
          {WORDS.track}
        </a>
      ) : parcel.trackingUrl ? (
        // A page Buildbase doesn't vouch for: text, never a link.
        <span className={`${hint} [overflow-wrap:anywhere]`}>
          {parcel.trackingUrl}
        </span>
      ) : null}
      {returning ? (
        <div className="flex flex-col gap-3" data-order-returned-confirm>
          <p className="m-0">{WORDS.returnedLead}</p>
          <DialogActions>
            <button
              type="button"
              disabled={busy}
              onClick={() => onAskReturned(false)}
              className={buttonClasses('outline')}
            >
              {WORDS.returnedNo}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => onMove('returned')}
              className={buttonClasses('danger-fill')}
            >
              {WORDS.returnedYes}
            </button>
          </DialogActions>
        </div>
      ) : (
        <span className="flex flex-wrap gap-2 empty:hidden">
          {MOVES.filter(
            (status) =>
              next.includes(status) &&
              // "On its way" is for a parcel that hasn't gone, or was
              // turned away once; "Returned" only for one that has.
              !(status === 'returned' && parcel.status === 'label_created')
          ).map((status) => (
            <button
              key={status}
              type="button"
              disabled={busy}
              onClick={() =>
                status === 'returned' ? onAskReturned(true) : onMove(status)
              }
              className={buttonClasses('outline')}
              data-order-move={status}
            >
              {WORDS.moves[status]}
            </button>
          ))}
        </span>
      )}
    </li>
  );
}

/** Mark shipped: the carrier, the tracking and how many are in it. */
function ParcelForm({
  left,
  single,
  lineKey,
  held,
  busy,
  onCancel,
  onSend,
}: {
  left: number;
  /** One product in the order, so a parcel may carry some of it. */
  single: boolean;
  lineKey: string;
  held: boolean;
  busy: boolean;
  onCancel: () => void;
  onSend: (input: ReturnType<typeof parcelOf>['input']) => void;
}) {
  const [carrier, setCarrier] = useState<string>('');
  const [name, setName] = useState('');
  const [number, setNumber] = useState('');
  const [page, setPage] = useState('');
  const [units, setUnits] = useState(String(left));
  const [checked, setChecked] = useState(false);
  const [tried, setTried] = useState(false);
  const parcel = parcelOf({
    carrier,
    name,
    number,
    page,
    units: single && left > 1 ? units : null,
    left,
    lineKey,
    confirmAddress: held && checked,
  });
  const other = carrier === OTHER_CARRIER;

  return (
    <form
      noValidate
      className="flex flex-col gap-3"
      data-order-ship-form
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (!parcel.problems.length && (!held || checked)) onSend(parcel.input);
      }}
    >
      <p className={hint}>{WORDS.lead}</p>
      {held ? (
        <div className="flex flex-col gap-2">
          <p className="m-0">{WORDS.held}</p>
          <label className="flex items-start gap-2">
            <input
              type="checkbox"
              checked={checked}
              aria-invalid={tried && !checked ? true : undefined}
              onChange={(event) => setChecked(event.target.checked)}
              className="mt-1 size-4"
            />
            {WORDS.confirmAddress}
          </label>
        </div>
      ) : null}
      {single && left > 1 ? (
        <TextField
          label={WORDS.count(left)}
          inputMode="numeric"
          value={units}
          onChange={(event) => setUnits(event.target.value)}
          error={
            tried && parcel.problems.includes('units')
              ? WORDS.countWrong(left)
              : undefined
          }
        />
      ) : null}
      <SelectField
        label={WORDS.carrier}
        optional
        value={carrier}
        onChange={(event) => setCarrier(event.target.value)}
      >
        <option value="" />
        {CARRIERS.map((one) => (
          <option key={one} value={one}>
            {one}
          </option>
        ))}
        <option value={OTHER_CARRIER}>{WORDS.otherCarrier}</option>
      </SelectField>
      {other ? (
        <TextField
          label={WORDS.carrierName}
          optional
          value={name}
          maxLength={60}
          onChange={(event) => setName(event.target.value)}
        />
      ) : null}
      <TextField
        label={WORDS.number}
        optional
        value={number}
        maxLength={100}
        autoComplete="off"
        onChange={(event) => setNumber(event.target.value)}
      />
      {other ? (
        <TextField
          label={WORDS.link}
          optional
          type="url"
          placeholder="https://"
          value={page}
          maxLength={500}
          hint={WORDS.linkHint}
          onChange={(event) => setPage(event.target.value)}
          error={
            tried && parcel.problems.includes('page')
              ? WORDS.linkWrong
              : undefined
          }
        />
      ) : null}
      <DialogActions>
        <button
          type="button"
          disabled={busy}
          onClick={onCancel}
          className={buttonClasses('outline')}
        >
          {WORDS.cancel}
        </button>
        <button
          type="submit"
          disabled={busy}
          className={buttonClasses('primary')}
          data-order-ship-send
        >
          {busy ? WORDS.sending : WORDS.start}
        </button>
      </DialogActions>
    </form>
  );
}
