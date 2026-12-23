'use client';

import {
  browserTimeZone,
  emptyItemDraft,
  type ItemView,
  itemSlugFromTitle,
  minorAmountFromInput,
  type PublishedItemType,
  useSaveItem,
} from '@buildbase/sdk/react';
import { type FormEvent, useId, useMemo, useState } from 'react';
import { control } from '@/components/settings/parts';
import { buttonClasses } from '@/lib/button';
import {
  allZones,
  isZone,
  newCallTimes,
  withCallPrice,
  zoneNow,
} from '@/lib/selling/calls';
import { PRODUCT_LIMITS } from '@/lib/selling/seller-items';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';

const WORDS = CREATOR_SELLING_WORDS.productsTable.sheet.call;
const hint = 'text-lv-text-2 text-app-small m-0';

/**
 * A new call's first step (#369): its name, its price and the time zone its
 * hours are in. The price is asked here because Buildbase saves no call
 * without one, not even a draft (withCallPrice). The zone starts empty and the creator picks it, or presses the
 * button that names this device's: hours set in the wrong zone would sell
 * the wrong times. Then the call is made as a draft with Levuche's
 * starting hours and rules (newCallTimes), and Buildbase's own form opens
 * on it for the hours and the meeting link.
 */
export function NewCall({
  workspaceId,
  type,
  canManage,
  onMade,
}: {
  workspaceId: string;
  type: PublishedItemType;
  canManage: boolean;
  onMade: (item: ItemView) => void;
}) {
  const id = useId();
  const { save, saving, error, problems } = useSaveItem(workspaceId);
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [zone, setZone] = useState('');
  const [tried, setTried] = useState(false);
  const device = useMemo(() => zoneNow(browserTimeZone()), []);
  const zones = useMemo(
    () => [...new Set([...allZones(), device])].sort(),
    [device]
  );

  const draft = useMemo(() => emptyItemDraft(type), [type]);
  const currency = draft.variants[0]?.prices[0]?.currency ?? 'usd';
  const takesFree = type.definition.pricing.modes.includes('free');
  const amount = minorAmountFromInput(price, currency);
  const priceProblem =
    amount === null
      ? WORDS.priceProblem
      : amount === 0 && !takesFree
        ? WORDS.priceNotFree
        : null;

  const noName = tried && !name.trim();
  const noPrice = tried && priceProblem !== null;
  const noZone = tried && !isZone(zone);

  const make = async (event: FormEvent) => {
    event.preventDefault();
    setTried(true);
    const title = name.trim();
    if (!title || amount === null || priceProblem || !isZone(zone)) return;
    if (saving || !canManage) return;
    const made = await save({
      ...draft,
      variants: withCallPrice(draft.variants, amount),
      typeKey: type.key,
      title,
      slug: itemSlugFromTitle(title),
      booking: newCallTimes(zone),
    });
    if (made) onMade(made);
  };

  return (
    <form
      noValidate
      onSubmit={(event) => void make(event)}
      className="flex max-w-xl flex-col gap-5"
      data-new-call
    >
      <p className="m-0">{WORDS.lead}</p>
      <div className="flex flex-col gap-1">
        <label htmlFor={`${id}-name`} className="font-semibold">
          {WORDS.name}
        </label>
        <input
          id={`${id}-name`}
          className={control}
          value={name}
          maxLength={PRODUCT_LIMITS.title}
          aria-invalid={noName || undefined}
          aria-describedby={`${id}-name-hint`}
          onChange={(event) => setName(event.target.value)}
          data-new-call-name
        />
        <p id={`${id}-name-hint`} className={hint}>
          {noName ? WORDS.nameProblem : WORDS.nameHint}
        </p>
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor={`${id}-price`} className="font-semibold">
          {WORDS.price(currency.toUpperCase())}
        </label>
        <input
          id={`${id}-price`}
          className={control}
          inputMode="decimal"
          autoComplete="off"
          value={price}
          aria-invalid={noPrice || undefined}
          aria-describedby={`${id}-price-hint`}
          onChange={(event) => setPrice(event.target.value)}
          data-new-call-price
        />
        <p id={`${id}-price-hint`} className={hint}>
          {noPrice ? priceProblem : WORDS.priceHint}
          {takesFree ? ` ${WORDS.priceFree}` : null}
        </p>
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor={`${id}-zone`} className="font-semibold">
          {WORDS.zone}
        </label>
        <select
          id={`${id}-zone`}
          className={control}
          value={zone}
          aria-invalid={noZone || undefined}
          aria-describedby={`${id}-zone-hint`}
          onChange={(event) => setZone(event.target.value)}
          data-new-call-zone
        >
          <option value="">{WORDS.zoneChoose}</option>
          {zones.map((one) => (
            <option key={one} value={one}>
              {one.replaceAll('_', ' ')}
            </option>
          ))}
        </select>
        <p id={`${id}-zone-hint`} className={hint}>
          {noZone ? WORDS.zoneProblem : WORDS.zoneHint}
        </p>
        {zone ? null : (
          <p className={hint}>
            {WORDS.thisDevice(device.replaceAll('_', ' '))}{' '}
            <button
              type="button"
              onClick={() => setZone(device)}
              className="text-lv-link cursor-pointer border-0 bg-transparent p-0 font-[inherit] font-semibold"
              data-new-call-use-zone
            >
              {WORDS.takeZone(device.replaceAll('_', ' '))}
            </button>
          </p>
        )}
      </div>
      {error ? (
        <p role="alert" className="m-0" data-new-call-failed>
          {[WORDS.failed, error, ...problems.map((one) => one.message)].join(
            ' '
          )}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={saving || !canManage}
        className={buttonClasses('primary', 'self-start')}
        data-new-call-make
      >
        {saving ? WORDS.saving : WORDS.next}
      </button>
    </form>
  );
}
