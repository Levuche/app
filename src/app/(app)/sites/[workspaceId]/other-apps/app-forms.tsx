'use client';

import { type ReactNode, useActionState, useId } from 'react';
import { CopyAddress } from '@/components/copy-address';
import { type ButtonLook, buttonClasses } from '@/lib/button';
import {
  addApp,
  type AppsState,
  changeAppEvents,
  newAppKey,
  removeApp,
  resumeApp,
  sendAgain,
  testApp,
} from './actions';

const field =
  'min-h-app-control border-lv-line-strong bg-lv-surface text-lv-text w-full rounded-app-md border px-3 text-base focus-visible:border-lv-primary sm:text-app-body';

const EMPTY: AppsState = { url: '' };

/** An event to tick: its name and its words. */
export interface EventChoice {
  name: string;
  words: string;
}

/** What an action said, as a status line a screen reader hears. */
function Said({ state }: { state: AppsState }) {
  return (
    <p
      role="status"
      data-apps-said={state.failed ? 'failed' : state.said ? 'said' : undefined}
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

/** The signing key, the one time it's shown. */
function SigningKey({ value }: { value?: string }) {
  if (!value) return null;
  return (
    <div
      data-app-key
      className="border-lv-line rounded-app-md flex flex-col gap-2 border p-3"
    >
      <p className="m-0">
        This is the signing key. If you write your own code, use it to check
        that an event came from Levuche. Zapier and Make don’t need it. Copy it
        now, because it isn’t shown again.
      </p>
      <span className="flex items-center gap-2 break-all">
        <code>{value}</code>
        <CopyAddress
          compact
          label="Copy the signing key"
          address={value}
          url={value}
        />
      </span>
    </div>
  );
}

function Events({
  choices,
  picked,
}: {
  choices: readonly EventChoice[];
  picked: readonly string[];
}) {
  const id = useId();
  return (
    <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
      <legend className="mb-2 p-0 font-semibold">What to send</legend>
      {choices.map(({ name, words }) => (
        <span key={name} className="flex items-center gap-2">
          <input
            id={`${id}-${name}`}
            type="checkbox"
            name="event"
            value={name}
            defaultChecked={picked.includes(name)}
            className="accent-lv-primary size-5 shrink-0"
          />
          <label htmlFor={`${id}-${name}`}>{words}</label>
        </span>
      ))}
    </fieldset>
  );
}

/** The box for an address, and what it gets. */
export function AddApp({
  workspaceId,
  choices,
}: {
  workspaceId: string;
  choices: readonly EventChoice[];
}) {
  const id = useId();
  const [state, action, pending] = useActionState(addApp, EMPTY);
  return (
    <form action={action} className="flex flex-col gap-4" data-add-app>
      <input type="hidden" name="workspaceId" value={workspaceId} />
      <div className="flex flex-col gap-2">
        <label htmlFor={`${id}-url`} className="font-semibold">
          Address from the other app
        </label>
        <input
          id={`${id}-url`}
          name="url"
          type="url"
          inputMode="url"
          defaultValue={state.url}
          placeholder="https://"
          autoComplete="off"
          spellCheck={false}
          required
          maxLength={2000}
          aria-invalid={state.failed ? true : undefined}
          className={field}
        />
      </div>
      <Events choices={choices} picked={['form.answered']} />
      <button
        type="submit"
        disabled={pending}
        aria-busy={pending || undefined}
        className={buttonClasses('primary', 'self-start')}
      >
        {pending ? 'Adding…' : 'Add address'}
      </button>
      <Said state={state} />
      <SigningKey value={state.key} />
    </form>
  );
}

type Press = (state: AppsState, form: FormData) => Promise<AppsState>;

/** One button that acts on an address, or on one send. */
function PressForm({
  workspaceId,
  id,
  press,
  look = 'outline',
  busy,
  name,
  children,
}: {
  workspaceId: string;
  id: string;
  press: Press;
  look?: ButtonLook;
  busy: string;
  /** What a screen reader hears, where several buttons say the same. */
  name?: string;
  children: ReactNode;
}) {
  const [state, action, pending] = useActionState(press, EMPTY);
  return (
    <form action={action} className="flex flex-col gap-2">
      <input type="hidden" name="workspaceId" value={workspaceId} />
      <input type="hidden" name="id" value={id} />
      <button
        type="submit"
        disabled={pending}
        aria-busy={pending || undefined}
        aria-label={name}
        className={buttonClasses(look, 'self-start')}
      >
        {pending ? busy : children}
      </button>
      <Said state={state} />
      <SigningKey value={state.key} />
    </form>
  );
}

interface One {
  workspaceId: string;
  id: string;
  /** The other app's host, to tell its buttons from another's. */
  host: string;
}

export const TestApp = ({ host, ...one }: One) => (
  <PressForm
    {...one}
    press={testApp}
    busy="Sending…"
    name={`Send a test to ${host}`}
  >
    Send a test
  </PressForm>
);

export const ResumeApp = ({ host, ...one }: One) => (
  <PressForm
    {...one}
    press={resumeApp}
    look="primary"
    busy="Starting…"
    name={`Start again with ${host}`}
  >
    Start again
  </PressForm>
);

export const SendAgain = ({ host, ...one }: One) => (
  <PressForm
    {...one}
    press={sendAgain}
    busy="Sending…"
    name={`Send this one to ${host} again`}
  >
    Send again
  </PressForm>
);

const summary = buttonClasses(
  'outline',
  'cursor-pointer list-none self-start [&::-webkit-details-marker]:hidden'
);

/** What an address gets, its key and removing it, closed until opened. */
export function ChangeApp({
  workspaceId,
  id,
  host,
  choices,
  picked,
}: One & { choices: readonly EventChoice[]; picked: readonly string[] }) {
  const [state, action, pending] = useActionState(changeAppEvents, EMPTY);
  return (
    <details data-change-app className="flex flex-col gap-2">
      <summary className={summary} aria-label={`Change what ${host} gets`}>
        Change
      </summary>
      <div className="mt-3 flex flex-col gap-5">
        <form action={action} className="flex flex-col gap-3">
          <input type="hidden" name="workspaceId" value={workspaceId} />
          <input type="hidden" name="id" value={id} />
          <Events choices={choices} picked={picked} />
          <button
            type="submit"
            disabled={pending}
            aria-busy={pending || undefined}
            className={buttonClasses('primary', 'self-start')}
          >
            {pending ? 'Saving…' : 'Save'}
          </button>
          <Said state={state} />
        </form>
        <PressForm
          workspaceId={workspaceId}
          id={id}
          press={newAppKey}
          busy="Making…"
          name={`Make a new signing key for ${host}`}
        >
          Make a new signing key
        </PressForm>
        <PressForm
          workspaceId={workspaceId}
          id={id}
          press={removeApp}
          look="danger"
          busy="Removing…"
          name={`Stop sending to ${host} and remove it`}
        >
          Stop sending and remove
        </PressForm>
      </div>
    </details>
  );
}
