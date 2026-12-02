'use client';

import { useTracking } from '@buildbase/sdk/tracking';
import { useActionState, useId, useRef, useState } from 'react';
import { useHandleCheck } from '@/components/handle-check';
import { buttonClasses } from '@/lib/button';
import { HANDLE, siteAddress } from '@/lib/handle';
import { createSite } from './actions';

const field =
  'min-h-control border-lv-field-border bg-lv-card text-lv-text w-full rounded-tile border-2 px-3 text-base focus-visible:border-lv-primary sm:text-body';

/**
 * The site's name and address, starting from `handle` when the visitor came
 * from a free address, and from `example` (category/slug) when they came
 * from an example page. Works before the page's script loads, and keeps what
 * was typed when the server sends it back with a problem.
 */
export function NewSiteForm({
  handle: asked = '',
  example,
  exampleCategory,
}: {
  handle?: string;
  example?: string;
  exampleCategory?: string;
}) {
  const { track } = useTracking();
  const [state, action, pending] = useActionState(createSite, {
    name: '',
    handle: asked,
  });
  const id = useId();
  const handleInput = useRef<HTMLInputElement>(null);
  const [handle, setHandle] = useState(state.handle);
  const check = useHandleCheck(handle);

  return (
    <form
      action={action}
      className="flex flex-col gap-5"
      onSubmit={() => {
        // Only the example's category: nothing about the creator.
        if (exampleCategory)
          track('start_from_example', { category: exampleCategory });
      }}
    >
      {example && <input type="hidden" name="example" value={example} />}
      <div className="flex flex-col gap-2">
        <label htmlFor={`${id}-name`} className="font-semibold">
          Page name
        </label>
        <input
          id={`${id}-name`}
          name="name"
          required
          maxLength={60}
          autoComplete="off"
          defaultValue={state.name}
          className={field}
        />
      </div>
      <div className="flex flex-col gap-2">
        <label htmlFor={`${id}-handle`} className="font-semibold">
          Address
        </label>
        <div className="flex items-center gap-2">
          <input
            id={`${id}-handle`}
            name="handle"
            required
            minLength={HANDLE.min}
            maxLength={HANDLE.max}
            pattern={HANDLE.pattern}
            autoCapitalize="none"
            autoComplete="off"
            spellCheck={false}
            aria-describedby={`${id}-handle-hint ${id}-handle-check`}
            defaultValue={state.handle}
            onChange={(event) => setHandle(event.target.value)}
            ref={handleInput}
            className={field}
          />
          <span className="text-lv-text-2 shrink-0">.levuche.page</span>
        </div>
        <p id={`${id}-handle-hint`} className="text-lv-text-2 text-small m-0">
          3 to 30 lowercase letters and numbers, with single hyphens between
          them.
        </p>
        <div id={`${id}-handle-check`} role="status" className="text-small">
          {check?.available && (
            <p className="text-lv-success m-0 font-semibold">
              {siteAddress(check.handle)} is free.
            </p>
          )}
          {check && !check.available && (
            <p className="text-lv-danger m-0 font-semibold">{check.message}</p>
          )}
        </div>
        {check && check.suggestions.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-lv-text-2 text-small">Free instead:</span>
            {check.suggestions.map((name) => (
              <button
                key={name}
                type="button"
                className={buttonClasses('outline')}
                aria-label={`Use ${siteAddress(name)}`}
                onClick={() => {
                  if (handleInput.current) {
                    handleInput.current.value = name;
                    handleInput.current.focus();
                  }
                  setHandle(name);
                }}
              >
                {name}
              </button>
            ))}
          </div>
        )}
      </div>
      {state.error && (
        <p role="alert" className="text-lv-danger m-0 font-semibold">
          {state.error}
        </p>
      )}
      <button
        type="submit"
        aria-busy={pending}
        disabled={pending}
        className={buttonClasses('primary', 'self-start')}
      >
        {pending ? 'Making your page…' : 'Make the page'}
      </button>
    </form>
  );
}
