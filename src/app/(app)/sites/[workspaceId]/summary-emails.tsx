'use client';

import { useActionState, useId } from 'react';
import { buttonClasses } from '@/lib/button';
import { saveSummaryEmails, type SummaryResult } from './summary-actions';

/** Which summary emails this person gets about the page, and only they. */
export function SummaryEmails({
  workspaceId,
  choices,
}: {
  workspaceId: string;
  choices: readonly { kind: string; words: string; on: boolean }[];
}) {
  const id = useId();
  const [saved, save, saving] = useActionState<SummaryResult, FormData>(
    saveSummaryEmails,
    null
  );
  return (
    <form action={save} className="flex flex-col gap-3" data-summary-emails>
      <input type="hidden" name="workspaceId" value={workspaceId} />
      <fieldset className="m-0 flex min-w-0 flex-col gap-1 border-0 p-0">
        <legend className="mb-2 p-0">
          These come to your own email. Your teammates choose theirs.
        </legend>
        {choices.map(({ kind, words, on }) => (
          <span key={kind} className="flex min-h-11 items-center gap-3">
            <input
              id={`${id}-${kind}`}
              name="kind"
              value={kind}
              type="checkbox"
              defaultChecked={on}
              className="accent-lv-primary size-5 shrink-0"
            />
            <label htmlFor={`${id}-${kind}`} className="font-semibold">
              {words}
            </label>
          </span>
        ))}
      </fieldset>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={saving}
          aria-busy={saving || undefined}
          className={buttonClasses('outline')}
        >
          {saving ? 'Saving…' : 'Save'}
        </button>
        <p
          role="status"
          data-summary-status
          className="text-app-small m-0 empty:hidden"
        >
          {saved?.message ?? ''}
        </p>
      </div>
    </form>
  );
}
