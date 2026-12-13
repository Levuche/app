'use client';

import { useId, useRef, useState, type ReactNode } from 'react';
import { Sheet } from '@/components/sheet';
import { buttonClasses, type ButtonLook } from '@/lib/button';

/**
 * Every action on the team's showcase screen goes through this (owner, 9 Dec
 * 2026): a stray press must never make a page ordinary, permanent or a
 * showcase, share it or delete anything. The button opens a sheet that says
 * what happens; the action's own button appears only once the page's
 * address (its handle) is typed exactly. The server checks the typed
 * address again (actions.ts `confirmed`), so a form sent without the sheet
 * does nothing.
 *
 * With `action`, the sheet holds its own form with `fields`. With `formId`,
 * the typed address and the button belong to that form instead (the
 * attribute `form=`), for a form with its own inputs or answer.
 * `phraseFrom` names an input whose value is the address to type, read when
 * the sheet opens (Make it a showcase, where it's typed in the form).
 */
export function ConfirmAction({
  label,
  look = 'outline',
  title,
  phrase,
  phraseFrom,
  confirmLabel,
  danger,
  action,
  formId,
  fields = {},
  reason,
  children,
}: {
  label: string;
  look?: ButtonLook;
  title: string;
  phrase?: string;
  phraseFrom?: string;
  confirmLabel: string;
  danger?: boolean;
  action?: (form: FormData) => void | Promise<void>;
  formId?: string;
  fields?: Record<string, string>;
  /**
   * A written reason the action needs (restore and override, owner, 9 Dec
   * 2026): a box sent as `reason`, and the button shows only once it holds
   * at least `min` characters. The server checks it again.
   */
  reason?: { label: string; min: number; hint?: string };
  children: ReactNode;
}) {
  const id = useId().replace(/:/g, '');
  const sheet = useRef<HTMLDialogElement>(null);
  const [asked, setAsked] = useState(phrase ?? '');
  const [typed, setTyped] = useState('');
  const [why, setWhy] = useState('');
  const matches =
    asked !== '' &&
    typed.trim().toLowerCase() === asked &&
    (!reason || why.trim().length >= reason.min);

  function open() {
    let wanted = phrase ?? '';
    if (phraseFrom) {
      const input = document.getElementById(phraseFrom) as HTMLInputElement;
      const form = input?.form;
      // The form's own fields first: nothing to confirm without them.
      if (form && !form.reportValidity()) return;
      wanted = input?.value.trim().toLowerCase() ?? '';
    }
    if (!wanted) return;
    setAsked(wanted);
    setTyped('');
    setWhy('');
    sheet.current?.showModal();
  }

  const confirm = (
    <>
      {reason ? (
        <div className="flex flex-col gap-2">
          <label htmlFor={`${id}-reason`} className="font-semibold">
            {reason.label}
          </label>
          {reason.hint ? (
            <span
              id={`${id}-reason-hint`}
              className="text-lv-text-2 text-app-small"
            >
              {reason.hint}
            </span>
          ) : null}
          <textarea
            id={`${id}-reason`}
            name="reason"
            form={formId}
            value={why}
            onChange={(event) => setWhy(event.target.value)}
            required
            minLength={reason.min}
            maxLength={500}
            rows={3}
            aria-describedby={reason.hint ? `${id}-reason-hint` : undefined}
            data-confirm-reason
            className="border-lv-line-strong bg-lv-surface text-lv-text rounded-app-md border p-3 font-[inherit]"
          />
        </div>
      ) : null}
      <div className="flex flex-col gap-2">
        <label htmlFor={`${id}-confirm`} className="font-semibold">
          Type <span className="font-mono break-all">{asked}</span> to confirm
        </label>
        <input
          id={`${id}-confirm`}
          name="confirm"
          form={formId}
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          data-confirm-input
          className="border-lv-line-strong bg-lv-surface text-lv-text rounded-app-md min-h-app-control border px-3 font-[inherit]"
        />
      </div>
      <div className="flex flex-wrap gap-3">
        {matches ? (
          <button
            type="submit"
            form={formId}
            data-confirm-button
            onClick={() => {
              // Close once the form has been sent, not before.
              setTimeout(() => sheet.current?.close(), 0);
            }}
            className={buttonClasses(danger ? 'danger' : 'primary')}
          >
            {confirmLabel}
          </button>
        ) : null}
        <button
          type="button"
          onClick={() => sheet.current?.close()}
          className={buttonClasses('outline')}
        >
          Cancel
        </button>
      </div>
    </>
  );

  return (
    <>
      <button
        type="button"
        onClick={open}
        data-confirm-open={label}
        className={buttonClasses(look, 'self-start whitespace-nowrap')}
      >
        {label}
      </button>
      <Sheet ref={sheet} id={`confirm-${id}`} title={title}>
        <div className="flex flex-col gap-3">{children}</div>
        {action ? (
          <form action={action} className="flex flex-col gap-4">
            {Object.entries(fields).map(([name, value]) => (
              <input key={name} type="hidden" name={name} value={value} />
            ))}
            {confirm}
          </form>
        ) : (
          <div className="flex flex-col gap-4">{confirm}</div>
        )}
      </Sheet>
    </>
  );
}
