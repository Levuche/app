'use client';

import { useActionState, useEffect, useId, useState } from 'react';
import { useHandleCheck } from '@/components/handle-check';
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

/** The address around the handle field: .levuche.page, or the dev host. */
const around = addressAround();

const field =
  'min-h-app-control border-lv-line-strong bg-lv-surface text-lv-text w-full rounded-app-md border px-3 text-base focus-visible:border-lv-primary sm:text-app-body';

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
          <div className="flex items-center gap-2">
            {around.before ? (
              <span className="text-lv-text-2 shrink-0">{around.before}</span>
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
              className={field}
            />
            {around.after ? (
              <span className="text-lv-text-2 shrink-0">{around.after}</span>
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
