'use client';

import { useActionState, useId } from 'react';
import { buttonClasses } from '@/lib/button';
import {
  checkDomainNow,
  connectDomain,
  type DomainFormState,
  removeDomain,
} from './actions';

const field =
  'min-h-app-control border-lv-line-strong bg-lv-surface text-lv-text w-full rounded-app-md border px-3 text-base focus-visible:border-lv-primary sm:text-app-body';

const EMPTY: DomainFormState = { domain: '' };

/** What an action said, as a status line a screen reader hears. */
function Said({ state }: { state: DomainFormState }) {
  return (
    <p
      role="status"
      data-domain-said={
        state.failed ? 'failed' : state.said ? 'said' : undefined
      }
      className={
        state.failed
          ? 'text-lv-danger m-0 font-semibold empty:hidden'
          : 'm-0 font-semibold empty:hidden'
      }
    >
      {state.failed ?? state.said ?? ''}
    </p>
  );
}

/** The box for the domain to use (#591). */
export function ConnectDomain({ workspaceId }: { workspaceId: string }) {
  const id = useId();
  const [state, action, pending] = useActionState(connectDomain, EMPTY);
  return (
    <form action={action} className="flex flex-col gap-2" data-connect-domain>
      <input type="hidden" name="workspaceId" value={workspaceId} />
      <label htmlFor={`${id}-domain`} className="font-semibold">
        Domain
      </label>
      <input
        id={`${id}-domain`}
        name="domain"
        defaultValue={state.domain}
        placeholder="www.yourname.com"
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        inputMode="url"
        required
        maxLength={253}
        aria-invalid={state.failed ? true : undefined}
        className={field}
      />
      <button
        type="submit"
        disabled={pending}
        aria-busy={pending || undefined}
        className={buttonClasses('primary', 'self-start')}
      >
        {pending ? 'Adding…' : 'Add domain'}
      </button>
      <Said state={state} />
    </form>
  );
}

/** Check again: reads the records and the certificate now. */
export function CheckDomain({ workspaceId }: { workspaceId: string }) {
  const [state, action, pending] = useActionState(checkDomainNow, EMPTY);
  return (
    <form action={action} className="flex flex-col gap-2" data-check-domain>
      <input type="hidden" name="workspaceId" value={workspaceId} />
      <button
        type="submit"
        disabled={pending}
        aria-busy={pending || undefined}
        className={buttonClasses('primary', 'self-start')}
      >
        {pending ? 'Checking…' : 'Check again'}
      </button>
      <Said state={state} />
    </form>
  );
}

/**
 * Remove domain, behind a second press: it stops the domain at once, so
 * it's under a closed "Remove domain" until opened.
 */
export function RemoveDomain({
  workspaceId,
  hostname,
}: {
  workspaceId: string;
  hostname: string;
}) {
  const [state, action, pending] = useActionState(removeDomain, EMPTY);
  return (
    <details className="group flex flex-col gap-2" data-remove-domain>
      <summary
        className={buttonClasses(
          'outline',
          'cursor-pointer list-none self-start [&::-webkit-details-marker]:hidden'
        )}
      >
        Remove domain
      </summary>
      <form action={action} className="mt-3 flex flex-col gap-2">
        <input type="hidden" name="workspaceId" value={workspaceId} />
        <p className="m-0">
          Visitors to {hostname} won’t reach your page any more, and your
          levuche.page address is the main one again. Removing it doesn’t refund
          the year: for that, write to us within 14 days of paying.
        </p>
        <button
          type="submit"
          disabled={pending}
          aria-busy={pending || undefined}
          className={buttonClasses('danger', 'self-start')}
        >
          {pending ? 'Removing…' : `Remove ${hostname}`}
        </button>
        <Said state={state} />
      </form>
    </details>
  );
}
