'use client';

import { useActionState, useId, useState } from 'react';
import { buttonClasses } from '@/lib/button';
import {
  MAX_POLICY_TITLE,
  POLICY_SUGGESTIONS,
  type PolicyKind,
  type SuggestedKind,
} from '@/lib/policies';
import { createPolicy } from '../policy-actions';

const field =
  'min-h-control border-lv-field-border bg-lv-card text-lv-text aria-invalid:border-lv-danger w-full rounded-tile border-2 px-3 text-base focus-visible:border-lv-primary sm:text-body';

/**
 * The kinds of policy to start from, each with what it's for, then
 * Something else with a title to type. Works before the page's script
 * loads: the title box is always there, and only Something else reads it.
 */
export function NewPolicyForm({
  workspaceId,
  kinds,
}: {
  workspaceId: string;
  /** The suggested kinds the page doesn't have yet. */
  kinds: SuggestedKind[];
}) {
  const [state, action, pending] = useActionState(createPolicy, {});
  const [kind, setKind] = useState<PolicyKind>(kinds[0] ?? 'other');
  const id = useId();

  return (
    <form action={action} className="flex max-w-2xl flex-col gap-5">
      <input type="hidden" name="workspaceId" value={workspaceId} />
      <fieldset className="m-0 flex flex-col gap-3 border-0 p-0">
        <legend className="mb-3 p-0 font-semibold">
          Which policy do you want to write?
        </legend>
        {kinds.map((one) => (
          <label
            key={one}
            className="border-lv-border bg-lv-card rounded-tile has-[:checked]:border-lv-primary flex cursor-pointer items-start gap-3 border-2 p-4"
          >
            <input
              type="radio"
              name="kind"
              value={one}
              checked={kind === one}
              onChange={() => setKind(one)}
              aria-describedby={`${id}-${one}`}
              className="mt-1 size-5 shrink-0"
            />
            <span className="flex flex-col gap-1">
              <span className="font-semibold">
                {POLICY_SUGGESTIONS[one].title}
              </span>
              <span id={`${id}-${one}`} className="text-lv-text-2 text-small">
                {POLICY_SUGGESTIONS[one].hint}
              </span>
            </span>
          </label>
        ))}
        <label className="border-lv-border bg-lv-card rounded-tile has-[:checked]:border-lv-primary flex cursor-pointer items-start gap-3 border-2 p-4">
          <input
            type="radio"
            name="kind"
            value="other"
            checked={kind === 'other'}
            onChange={() => setKind('other')}
            aria-describedby={`${id}-other`}
            className="mt-1 size-5 shrink-0"
          />
          <span className="flex flex-col gap-1">
            <span className="font-semibold">Something else</span>
            <span id={`${id}-other`} className="text-lv-text-2 text-small">
              Shipping, cookies, house rules: any page of your own.
            </span>
          </span>
        </label>
      </fieldset>
      <div className="flex flex-col gap-2">
        <label htmlFor={`${id}-title`} className="font-semibold">
          Title for something else
        </label>
        <input
          id={`${id}-title`}
          name="title"
          maxLength={MAX_POLICY_TITLE}
          autoComplete="off"
          defaultValue={state.title}
          placeholder="Shipping and returns"
          onFocus={() => setKind('other')}
          className={field}
        />
      </div>
      <p className="text-lv-text-2 m-0">
        It starts with headings and hints for what to write. It’s a starting
        point, not legal advice.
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
        {pending ? 'Starting…' : 'Start writing'}
      </button>
    </form>
  );
}
