'use client';

import { useActionState, useEffect, useId, useState } from 'react';
import { useHandleCheck } from '@/components/handle-check';
import { WhenLiveNote } from '@/components/when-live';
import { useTrackEvent } from '@/hooks/use-track-event';
import { buttonClasses } from '@/lib/button';
import {
  addressAround,
  HANDLE,
  siteAddress,
  TYPED_HANDLE_PATTERN,
} from '@/lib/handle';
import { policyDay } from '@/lib/policies';
import { changeHandle } from './handle-actions';

/** The address field: the handle typed in, the rest of the address inside the same box (#915). */
const addressFrame =
  'bg-lv-surface border-lv-line-strong focus-within:border-lv-primary focus-within:ring-lv-primary rounded-app-md min-h-app-control flex focus-within:ring-1 items-center overflow-hidden border';
const addressInput =
  'text-lv-text min-h-app-control w-full min-w-0 flex-1 border-0 bg-transparent px-3 text-base outline-none sm:text-app-body';

/** The address around the handle field: .levuche.page, or the dev host. */
const around = addressAround();

/**
 * Changing the page's address (#31), in Settings: the old addresses that
 * still send visitors on, then a box for the new one, checked as it's
 * typed. Admins only; others see the old addresses with nothing to change.
 */
export function ChangeHandle({
  workspaceId,
  handle: current,
  held,
  holdDays,
  admin,
}: {
  workspaceId: string;
  handle: string;
  /** Old addresses that still send visitors on, and when each is freed. */
  held: { handle: string; freeAt: string }[];
  holdDays: number;
  admin: boolean;
}) {
  const id = useId();
  const [state, action, pending] = useActionState(changeHandle, {
    handle: '',
  });
  const send = useTrackEvent();
  useEffect(() => {
    // Only a changed address comes back with a line to say (#166).
    if (state.said) send('handle_claimed');
  }, [state, send]);
  const [typed, setTyped] = useState(state.handle);
  const wanted = typed.trim().toLowerCase();
  const takingBack = held.some((one) => one.handle === wanted);
  const check = useHandleCheck(takingBack || wanted === current ? '' : typed);

  return (
    <div className="flex flex-col gap-4" data-change-handle>
      {held.length ? (
        <div className="flex flex-col gap-2">
          <p className="m-0">
            These old addresses still send visitors to your page:
          </p>
          <ul data-held-handles className="m-0 flex flex-col gap-1 pl-5">
            {held.map((one) => (
              <li key={one.handle}>
                <span className="font-semibold break-all">
                  {siteAddress(one.handle)}
                </span>
                , until {policyDay(one.freeAt)}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {admin ? (
        <form
          action={action}
          aria-label="Change your address"
          className="flex flex-col gap-3"
        >
          <input type="hidden" name="workspaceId" value={workspaceId} />
          <label htmlFor={`${id}-handle`} className="font-semibold">
            New address
          </label>
          <p id={`${id}-hint`} className="text-lv-text-2 text-app-small m-0">
            Your old address sends visitors here for {holdDays} days, so links
            and QR codes you’ve shared keep working until then. After that,
            anyone can take it. You can take it back until then.
          </p>
          <WhenLiveNote when="now" />
          <div className={addressFrame}>
            {around.before ? (
              <span className="bg-lv-surface-2 text-lv-text-2 flex items-center self-stretch ps-3 whitespace-nowrap">
                {around.before}
              </span>
            ) : null}
            <input
              id={`${id}-handle`}
              name="handle"
              required
              minLength={HANDLE.min}
              maxLength={HANDLE.max}
              pattern={TYPED_HANDLE_PATTERN}
              autoCapitalize="none"
              autoComplete="off"
              spellCheck={false}
              aria-describedby={`${id}-hint ${id}-check`}
              defaultValue={state.handle}
              onChange={(event) => setTyped(event.target.value)}
              className={addressInput}
            />
            {around.after ? (
              <span className="bg-lv-surface-2 text-lv-text-2 border-lv-line flex items-center self-stretch border-s px-3 whitespace-nowrap">
                {around.after}
              </span>
            ) : null}
          </div>
          <div id={`${id}-check`} role="status" className="text-app-small">
            {takingBack ? (
              <p className="text-lv-success m-0 font-semibold">
                This was your address. You can take it back.
              </p>
            ) : null}
            {check?.available ? (
              <p className="text-lv-success m-0 font-semibold">
                {siteAddress(check.handle)} is free.
              </p>
            ) : null}
            {check && !check.available ? (
              <p className="text-lv-danger m-0 font-semibold">
                {check.message}
              </p>
            ) : null}
          </div>
          <p role="status" className="m-0 font-semibold empty:hidden">
            {pending ? '' : state.said}
          </p>
          {state.failed && !pending ? (
            <p role="alert" className="text-lv-danger m-0 font-semibold">
              {state.failed}
            </p>
          ) : null}
          <button
            type="submit"
            aria-busy={pending}
            disabled={pending}
            className={buttonClasses('outline', 'self-start')}
          >
            {pending ? 'Changing…' : 'Change address'}
          </button>
        </form>
      ) : null}
    </div>
  );
}
