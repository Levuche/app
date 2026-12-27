'use client';

import { useActionState, useEffect, useRef } from 'react';
import { PressOnce } from '@/components/press-once';
import { DialogActions, Sheet } from '@/components/sheet';
import { buttonClasses } from '@/lib/button';
import { CANCEL_WORDS as WORDS, REFUND_POLICY_URL } from '@/lib/cancel';
import { CONTACT_URL } from '@/lib/fonts';
import { cancelPurchase } from './cancel-actions';

/** One thing the page holds, as Settings > Payment lists it. */
export interface CancelRow {
  grantId: string;
  name: string;
  after: string;
  paidAt: string | null;
  /** When it was cancelled, and whether the team closed it, or null. */
  asked: { at: string; closed: boolean } | null;
}

const link = 'text-lv-link font-semibold underline-offset-4 hover:underline';

/**
 * Settings > Payment, Changed your mind?: each thing bought from Levuche in
 * the last 14 days, with "Withdraw from contract here" and, in a sheet that
 * says what happens, "Confirm withdrawal". The EU's rules ask for these two
 * steps and these words (src/lib/cancel.ts). For the owner and admins;
 * `rows` null when Buildbase couldn't say what the page holds.
 */
export function CancelPurchases({
  workspaceId,
  rows,
  person,
}: {
  workspaceId: string;
  rows: readonly CancelRow[] | null;
  /** Whose name and email the confirmation carries: the person signed in. */
  person: { name: string; email: string };
}) {
  return (
    <section
      id="cancel"
      aria-labelledby="cancel-title"
      data-cancel-purchases
      className="border-lv-line flex scroll-mt-4 flex-col gap-3 border-t pt-4"
    >
      <h2 id="cancel-title" className="text-app-body-strong m-0 font-semibold">
        {WORDS.title}
      </h2>
      <p className="m-0">
        {WORDS.intro}{' '}
        <a
          href={REFUND_POLICY_URL}
          target="_blank"
          rel="noopener"
          className={link}
        >
          Refund policy
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      </p>
      {rows === null ? (
        <p className="m-0" data-cancel-unknown="">
          {WORDS.cantShow}{' '}
          <a href={CONTACT_URL} className={link}>
            Write to us
          </a>
        </p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-3 p-0">
          {rows.map((row) => (
            <CancelOne
              key={row.grantId}
              workspaceId={workspaceId}
              row={row}
              person={person}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

function CancelOne({
  workspaceId,
  row,
  person,
}: {
  workspaceId: string;
  row: CancelRow;
  person: { name: string; email: string };
}) {
  const sheet = useRef<HTMLDialogElement>(null);
  const status = useRef<HTMLParagraphElement>(null);
  const [answer, confirm] = useActionState(cancelPurchase, null);
  // The sheet goes with the button once it's cancelled, so the person is
  // taken to what it says instead.
  useEffect(() => {
    if (answer?.ok) status.current?.focus();
  }, [answer]);
  const { asked } = row;
  const id = `cancel-${row.grantId}`;
  return (
    <li
      data-cancel-row={asked ? 'asked' : 'open'}
      className="border-lv-line rounded-app-md flex flex-col gap-2 border p-3"
    >
      <h3 className="text-app-body m-0 font-semibold">{row.name}</h3>
      <p className="text-lv-text-2 text-app-small m-0">
        {asked
          ? asked.closed
            ? WORDS.closed(asked.at)
            : WORDS.asked(asked.at)
          : WORDS.until(row.paidAt)}
      </p>
      <p
        ref={status}
        role="status"
        tabIndex={-1}
        data-cancel-status=""
        className="m-0 font-semibold break-words outline-none empty:hidden"
      >
        {answer?.ok ? answer.message : ''}
      </p>
      {asked ? null : (
        <>
          <button
            type="button"
            onClick={() => sheet.current?.showModal()}
            // The words on it first, then which one it is.
            aria-label={`${WORDS.button}: ${row.name}`}
            className={buttonClasses('outline', 'self-start')}
          >
            {WORDS.button}
          </button>
          <Sheet ref={sheet} id={id} title={WORDS.sheetTitle}>
            <div className="flex flex-col gap-2">
              <p className="m-0 font-semibold">{row.name}</p>
              <p className="m-0">{WORDS.money}</p>
              <p className="m-0">{row.after}</p>
              <dl className="text-lv-text-2 text-app-small m-0 flex flex-col gap-1">
                {person.name ? (
                  <div>
                    <dt className="inline">Your name: </dt>
                    <dd className="m-0 inline break-words">{person.name}</dd>
                  </div>
                ) : null}
                <div>
                  <dt className="inline">We send the confirmation to: </dt>
                  <dd className="m-0 inline break-all">{person.email}</dd>
                </div>
              </dl>
              <p
                role="alert"
                className="text-lv-danger m-0 font-semibold empty:hidden"
              >
                {answer?.ok === false ? answer.message : ''}
              </p>
            </div>
            <DialogActions>
              <form method="dialog" className="contents">
                <button
                  type="submit"
                  // The attribute itself, so showModal() starts here each time.
                  ref={(button) => button?.setAttribute('autofocus', '')}
                  className={buttonClasses('secondary', 'max-sm:w-full')}
                >
                  {WORDS.keep}
                </button>
              </form>
              <form action={confirm} className="contents">
                <input type="hidden" name="workspaceId" value={workspaceId} />
                <input type="hidden" name="grantId" value={row.grantId} />
                <PressOnce
                  busy={WORDS.busy}
                  className={buttonClasses('danger-fill', 'max-sm:w-full')}
                >
                  {WORDS.confirm}
                </PressOnce>
              </form>
            </DialogActions>
          </Sheet>
        </>
      )}
    </li>
  );
}
