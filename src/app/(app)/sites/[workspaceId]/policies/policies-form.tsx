'use client';

import { useActionState, useId } from 'react';
import { buttonClasses } from '@/lib/button';
import {
  LEGAL_HINTS,
  LEGAL_KINDS,
  LEGAL_LABELS,
  type LegalForm,
} from '@/lib/legal';
import { savePolicies } from './actions';

const field =
  'min-h-control border-lv-field-border bg-lv-card text-lv-text aria-invalid:border-lv-danger w-full rounded-tile border-2 px-3 text-base focus-visible:border-lv-primary sm:text-body';

/**
 * A box for each policy link, with what it's for. Works before the page's
 * script loads, and keeps what was typed when the server sends it back
 * with a link to fix.
 */
export function PoliciesForm({
  workspaceId,
  initial,
}: {
  workspaceId: string;
  initial: LegalForm;
}) {
  const [state, action, pending] = useActionState(savePolicies, {
    values: initial,
  });
  const id = useId();

  return (
    <form
      action={action}
      noValidate
      aria-label="Your policy links"
      className="flex flex-col gap-5"
    >
      <input type="hidden" name="workspaceId" value={workspaceId} />
      {LEGAL_KINDS.map((kind) => {
        const error = state.errors?.[kind];
        return (
          <div key={kind} className="flex flex-col gap-2">
            <label htmlFor={`${id}-${kind}`} className="font-semibold">
              {LEGAL_LABELS[kind]}
            </label>
            <p
              id={`${id}-${kind}-hint`}
              className="text-lv-text-2 text-small m-0"
            >
              {LEGAL_HINTS[kind]}
            </p>
            <input
              id={`${id}-${kind}`}
              name={kind}
              type="url"
              inputMode="url"
              placeholder="https://"
              autoCapitalize="none"
              autoComplete="off"
              spellCheck={false}
              defaultValue={state.values[kind]}
              aria-invalid={error ? true : undefined}
              aria-describedby={`${id}-${kind}-hint${error ? ` ${id}-${kind}-error` : ''}`}
              className={field}
            />
            {error ? (
              <p
                id={`${id}-${kind}-error`}
                data-legal-error={kind}
                className="text-lv-danger text-small m-0 font-semibold"
              >
                {error}
              </p>
            ) : null}
          </div>
        );
      })}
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
        className={buttonClasses('primary', 'self-start')}
      >
        {pending ? 'Saving…' : 'Save links'}
      </button>
    </form>
  );
}
