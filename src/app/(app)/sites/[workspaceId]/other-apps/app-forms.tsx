'use client';

import {
  type ReactNode,
  useActionState,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import { Button } from '@/components/app-ui/button';
import { Checkbox, Radio } from '@/components/app-ui/choice';
import { ConfirmDialog } from '@/components/app-ui/dialog';
import { ErrorIcon, TextField } from '@/components/app-ui/field';
import { StatusChip } from '@/components/app-ui/status';
import { useToast } from '@/components/app-ui/toast';
import { LocalTime } from '@/components/local-time';
import {
  answerWords,
  type CheckBy,
  hostOf,
  secretHeader,
} from '@/lib/event-checks';
import {
  addApp,
  type AppsState,
  changeAppEvents,
  newAppSecret,
  removeApp,
  resumeApp,
  sendAgain,
  testApp,
} from './actions';
import { SecretOnce } from './secret-once';

const EMPTY: AppsState = { url: '' };

/** An event to tick: its name and its words. */
export interface EventChoice {
  name: string;
  words: string;
}

/** An address as its card shows it; never with its whole secret. */
export interface AppView {
  id: string;
  url: string;
  events: string[];
  checkBy: CheckBy;
  secretEnd: string;
  secretAt: string;
  pausedAt: string | null;
  last: { state: 'sent' | 'failed'; answer: number | null; at: string } | null;
}

/**
 * What came of a press, beside its button: it stays, so nobody has to catch
 * it, and a screen reader hears it.
 */
function Said({ state }: { state: AppsState }) {
  return (
    <div role="status" className="empty:hidden">
      {state.failed ? (
        <p
          data-apps-said="failed"
          className="text-lv-danger m-0 flex items-start gap-1.5"
        >
          <span className="mt-0.5 flex">
            <ErrorIcon />
          </span>
          <span className="min-w-0 wrap-anywhere">{state.failed}</span>
        </p>
      ) : state.said ? (
        <p data-apps-said="said" className="m-0 wrap-anywhere">
          <strong className="font-semibold">{state.said}</strong>
          {state.detail ? ` ${state.detail}` : ''}
        </p>
      ) : null}
    </div>
  );
}

/** Says what a press did in a toast, for one that leaves nothing in place. */
function useSaid(state: AppsState) {
  const toast = useToast();
  useEffect(() => {
    if (state.said) toast.show(state.said, { detail: state.detail });
  }, [state, toast]);
}

function Events({
  choices,
  picked,
  error,
}: {
  choices: readonly EventChoice[];
  picked: readonly string[];
  error?: string;
}) {
  const id = useId();
  return (
    <fieldset
      aria-describedby={error ? `${id}-error` : undefined}
      className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0"
    >
      <legend className="text-app-label mb-2 p-0">What to send</legend>
      {choices.map(({ name, words }) => (
        <Checkbox
          key={name}
          name="event"
          value={name}
          defaultChecked={picked.includes(name)}
          label={words}
        />
      ))}
      {error ? (
        <p
          id={`${id}-error`}
          role="alert"
          data-apps-said="failed"
          className="text-app-small text-lv-danger m-0 flex items-start gap-1"
        >
          <ErrorIcon />
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}

/** How the other app will know an event is really from Levuche. */
function Checks({ picked, form }: { picked: CheckBy; form?: string }) {
  return (
    <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
      <legend className="text-app-label mb-2 p-0">
        How it knows an event is really from Levuche
      </legend>
      <Radio
        form={form}
        name="check"
        value="secret"
        defaultChecked={picked === 'secret'}
        label="A secret sent with each event"
        hint="For Zapier, Make and n8n. No code needed."
      />
      <Radio
        form={form}
        name="check"
        value="signature"
        defaultChecked={picked === 'signature'}
        label="A signature on each event"
        hint="For an app you wrote yourself. Your code checks it, and the secret is never sent."
      />
    </fieldset>
  );
}

/** The box for an address, what it gets and how it checks. */
function AddApp({
  workspaceId,
  choices,
  state,
  action,
  pending,
}: {
  workspaceId: string;
  choices: readonly EventChoice[];
  state: AppsState;
  action: (form: FormData) => void;
  pending: boolean;
}) {
  return (
    <form action={action} className="flex flex-col gap-5" data-add-app>
      <input type="hidden" name="workspaceId" value={workspaceId} />
      <TextField
        label="Address from the other app"
        name="url"
        type="url"
        inputMode="url"
        defaultValue={state.url}
        placeholder="https://"
        autoComplete="off"
        spellCheck={false}
        required
        maxLength={2000}
        error={state.fix === 'url' ? state.failed : undefined}
      />
      <Events
        choices={choices}
        picked={state.events ?? ['form.answered']}
        error={state.fix === 'events' ? state.failed : undefined}
      />
      <Checks picked={state.checkBy ?? 'secret'} />
      <Button
        type="submit"
        look="primary"
        loading={pending}
        disabled={pending}
        className="self-start"
      >
        Add address
      </Button>
      {state.failed && !state.fix ? <Said state={state} /> : null}
    </form>
  );
}

type Press = (state: AppsState, form: FormData) => Promise<AppsState>;

/**
 * One button that acts on an address, or on one send, and goes once it's
 * done. It stays on the page unseen (`show`), or its message would go with it:
 * a toast says that it worked, and the focus moves to what it acted on.
 */
function PressForm({
  workspaceId,
  id,
  press,
  look = 'secondary',
  name,
  show,
  about,
  children,
}: {
  workspaceId: string;
  id: string;
  press: Press;
  look?: 'primary' | 'secondary';
  /** What a screen reader hears, where several buttons say the same. */
  name: string;
  show: boolean;
  /** The id of what it acts on. */
  about: string;
  children: ReactNode;
}) {
  const [state, action, pending] = useActionState(press, EMPTY);
  useSaid(state);
  useEffect(() => {
    if (state.said) document.getElementById(about)?.focus();
  }, [state, about]);
  return (
    <>
      {show ? (
        <form action={action} className="self-start">
          <input type="hidden" name="workspaceId" value={workspaceId} />
          <input type="hidden" name="id" value={id} />
          <Button
            type="submit"
            look={look}
            loading={pending}
            disabled={pending}
            aria-label={name}
          >
            {children}
          </Button>
        </form>
      ) : null}
      {state.failed && !pending ? <Said state={state} /> : null}
    </>
  );
}

/** Sends one that was given up on again, in the list of what went. */
export const SendAgain = ({
  host,
  ...one
}: {
  workspaceId: string;
  id: string;
  host: string;
  show: boolean;
  about: string;
}) => (
  <PressForm {...one} press={sendAgain} name={`Send this one to ${host} again`}>
    Send again
  </PressForm>
);

/** Whether anything went there with the secret it has now. */
const tested = (app: AppView) =>
  app.last !== null && app.last.at >= app.secretAt;

/** How the address is doing, in a word or two. */
function Standing({ app }: { app: AppView }) {
  if (app.pausedAt) return <StatusChip tone="fix">Stopped</StatusChip>;
  if (!tested(app)) return <StatusChip tone="info">Not tested yet</StatusChip>;
  return app.last?.state === 'sent' ? (
    <StatusChip tone="ok">Working</StatusChip>
  ) : (
    <StatusChip tone="fix">Last one failed</StatusChip>
  );
}

/**
 * The secret's last 4 characters and when it was made, to compare with the
 * other app's, and a new one behind a question: the old one stops at once.
 */
function Secret({ workspaceId, app }: { workspaceId: string; app: AppView }) {
  const [state, action, pending] = useActionState(newAppSecret, EMPTY);
  const id = useId().replace(/:/g, '');
  const ask = useRef<HTMLDialogElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const host = hostOf(app.url);
  const [seen, setSeen] = useState<AppsState | null>(null);
  const toast = useToast();
  useEffect(() => {
    if (state.made || state.failed) ask.current?.close();
  }, [state]);
  return (
    <div data-app-secret className="flex flex-col items-start gap-2">
      <p className="m-0 flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <span className="font-semibold">Secret</span>
        <span className="font-mono" aria-hidden>
          ••••••••{app.secretEnd}
        </span>
        <span className="sr-only">ends in {app.secretEnd}</span>
        <span className="text-lv-text-2 text-app-small">
          made <LocalTime iso={app.secretAt} />
        </span>
      </p>
      <p className="text-lv-text-2 text-app-small m-0">
        {app.checkBy === 'secret' ? (
          <>
            Sent with each event as{' '}
            <code className="break-all">{secretHeader(app.url)}</code>. If the
            one in the other app ends the same, it’s the right one.
          </>
        ) : (
          'It signs each event and is never sent. If the one in your code ends the same, it’s the right one.'
        )}
      </p>
      <form ref={form} id={`new-${id}`} action={action}>
        <input type="hidden" name="workspaceId" value={workspaceId} />
        <input type="hidden" name="id" value={app.id} />
      </form>
      <Button
        aria-label={`Make a new secret for ${host}`}
        onClick={() => ask.current?.showModal()}
      >
        Make a new secret
      </Button>
      {state.failed ? <Said state={state} /> : null}
      <ConfirmDialog
        ref={ask}
        id={`new-secret-${id}`}
        title="Make a new secret?"
        confirm="Make a new secret"
        cancel="Keep this one"
        busy={pending}
        onConfirm={() => form.current?.requestSubmit()}
      >
        <div className="flex flex-col gap-4">
          <p className="m-0 wrap-anywhere">
            The one ending in{' '}
            <strong className="text-lv-text font-mono">{app.secretEnd}</strong>{' '}
            stops working at once. Until you paste the new one there, {host} may
            refuse events. We try those again for about a day.
          </p>
          <Checks key={app.checkBy} picked={app.checkBy} form={`new-${id}`} />
        </div>
      </ConfirmDialog>
      {state.made && seen !== state ? (
        <SecretOnce
          {...state.made}
          onDone={(copied) => {
            setSeen(state);
            sayDone(toast, state, copied);
          }}
        />
      ) : null}
    </div>
  );
}

/** Once a secret's dialog is closed: a toast behind it would go unseen. */
function sayDone(
  toast: ReturnType<typeof useToast>,
  state: AppsState,
  copied: boolean
) {
  if (!state.said) return;
  toast.show(state.said, {
    detail: copied
      ? state.detail
      : 'You didn’t copy the secret. If the other app needs it, make a new one.',
  });
}

/** What an address gets, to tick again. */
function ChangeEvents({
  workspaceId,
  app,
  choices,
  state,
  action,
  pending,
}: {
  workspaceId: string;
  app: AppView;
  choices: readonly EventChoice[];
  state: AppsState;
  action: (form: FormData) => void;
  pending: boolean;
}) {
  return (
    <form
      action={action}
      data-change-app
      className="flex flex-col gap-3"
      aria-label={`What ${hostOf(app.url)} gets`}
    >
      <input type="hidden" name="workspaceId" value={workspaceId} />
      <input type="hidden" name="id" value={app.id} />
      <Events
        choices={choices}
        picked={state.events ?? app.events}
        error={state.fix === 'events' ? state.failed : undefined}
      />
      <Button
        type="submit"
        look="primary"
        loading={pending}
        disabled={pending}
        className="self-start"
      >
        Save
      </Button>
      {state.failed && !state.fix ? <Said state={state} /> : null}
    </form>
  );
}

/** Stops sending and removes it, behind a question. */
function RemoveApp({
  workspaceId,
  app,
  action,
  pending,
}: {
  workspaceId: string;
  app: AppView;
  action: (form: FormData) => void;
  pending: boolean;
}) {
  const id = useId().replace(/:/g, '');
  const ask = useRef<HTMLDialogElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const host = hostOf(app.url);
  return (
    <>
      <form ref={form} action={action} data-remove-app>
        <input type="hidden" name="workspaceId" value={workspaceId} />
        <input type="hidden" name="id" value={app.id} />
      </form>
      <Button
        look="danger"
        aria-label={`Remove ${host}`}
        onClick={() => ask.current?.showModal()}
      >
        Remove
      </Button>
      <ConfirmDialog
        ref={ask}
        id={`remove-${id}`}
        title="Stop sending and remove it?"
        confirm="Stop and remove"
        cancel="Keep it"
        danger
        busy={pending}
        onConfirm={() => form.current?.requestSubmit()}
      >
        <p className="m-0 wrap-anywhere">
          {host} gets no more events, and what’s still on its way isn’t sent.
          Adding it again makes a new secret.
        </p>
      </ConfirmDialog>
    </>
  );
}

/**
 * What can be done with an address, in one row. What came of the test and
 * the events to tick go under it: beside a button they'd push the others apart.
 */
function Actions({
  workspaceId,
  app,
  choices,
  remove,
  removing,
}: {
  workspaceId: string;
  app: AppView;
  choices: readonly EventChoice[];
  remove: (form: FormData) => void;
  removing: boolean;
}) {
  const [state, action, pending] = useActionState(testApp, EMPTY);
  const [changed, change, changing] = useActionState(changeAppEvents, EMPTY);
  // What was said when it was opened: saving says something new and closes it.
  const [openAt, setOpenAt] = useState<AppsState | null>(null);
  const open = openAt !== null && !(changed.said && changed !== openAt);
  const opener = useId();
  const panel = useId();
  useSaid(changed);
  useEffect(() => {
    if (changed.said) document.getElementById(opener)?.focus();
  }, [changed, opener]);
  return (
    <div className="border-lv-line flex flex-col gap-3 border-t pt-4">
      <div className="flex flex-wrap items-start gap-2">
        {app.pausedAt ? null : (
          <form action={action}>
            <input type="hidden" name="workspaceId" value={workspaceId} />
            <input type="hidden" name="id" value={app.id} />
            <Button
              type="submit"
              look={tested(app) ? 'secondary' : 'primary'}
              loading={pending}
              disabled={pending}
              aria-label={`Send a test to ${hostOf(app.url)}`}
            >
              Send a test
            </Button>
          </form>
        )}
        <Button
          id={opener}
          aria-label={`Change what ${hostOf(app.url)} gets`}
          aria-expanded={open}
          aria-controls={open ? panel : undefined}
          onClick={() => setOpenAt(open ? null : changed)}
        >
          Change what it gets
        </Button>
        <RemoveApp
          workspaceId={workspaceId}
          app={app}
          action={remove}
          pending={removing}
        />
      </div>
      {pending || app.pausedAt ? null : <Said state={state} />}
      {open ? (
        <div id={panel}>
          <ChangeEvents
            workspaceId={workspaceId}
            app={app}
            choices={choices}
            state={changed}
            action={change}
            pending={changing}
          />
        </div>
      ) : null}
    </div>
  );
}

/**
 * The addresses, each on its card, and the box for another. What's said once
 * a card has gone (removed) or the box has (the last one that fits) is held
 * here, so it's never lost with them.
 */
export function Apps({
  workspaceId,
  apps,
  choices,
  most,
}: {
  workspaceId: string;
  apps: readonly AppView[];
  choices: readonly EventChoice[];
  most: number;
}) {
  const [added, add, adding] = useActionState(addApp, EMPTY);
  const [removed, remove, removing] = useActionState(removeApp, EMPTY);
  const [seen, setSeen] = useState<AppsState | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const toast = useToast();
  useSaid(removed);
  // The button that was pressed is gone with its card.
  useEffect(() => {
    if (removed.said) heading.current?.focus();
  }, [removed]);
  const words = new Map(choices.map((choice) => [choice.name, choice.words]));

  return (
    <section
      data-apps
      aria-labelledby="apps-heading"
      className="flex max-w-180 flex-col gap-4"
    >
      <h2
        ref={heading}
        id="apps-heading"
        tabIndex={-1}
        className="text-app-title text-lv-text m-0 font-semibold outline-none"
      >
        Where events go
      </h2>
      {apps.map((app) => {
        const host = hostOf(app.url);
        const one = { workspaceId, id: app.id };
        return (
          <div
            key={app.id}
            data-app={app.pausedAt ? 'stopped' : 'on'}
            className="bg-lv-surface border-lv-line rounded-app-lg flex flex-col gap-4 border p-5"
          >
            <div className="flex flex-col gap-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3
                  id={`app-${app.id}`}
                  tabIndex={-1}
                  className="text-app-body m-0 font-semibold break-all outline-none"
                >
                  {host}
                </h3>
                <Standing app={app} />
              </div>
              <p className="text-lv-text-2 m-0 break-all">{app.url}</p>
              {app.last && tested(app) && !app.pausedAt ? (
                <p className="text-lv-text-2 text-app-small m-0 wrap-anywhere">
                  Last one <LocalTime iso={app.last.at} />:{' '}
                  {app.last.state === 'sent'
                    ? 'sent'
                    : answerWords(app.last.answer ?? 0, { ...app, host }).short}
                  .
                </p>
              ) : null}
            </div>
            <div className="flex flex-col gap-1">
              <span className="font-semibold">Gets</span>
              <ul className="m-0 flex list-disc flex-col gap-0.5 ps-5">
                {app.events.map((name) => (
                  <li key={name}>{words.get(name)}</li>
                ))}
              </ul>
            </div>
            <Secret workspaceId={workspaceId} app={app} />
            <div
              className={
                app.pausedAt
                  ? 'border-lv-line flex flex-col gap-2 border-t pt-4'
                  : 'contents'
              }
            >
              {app.pausedAt ? (
                <p className="text-lv-danger m-0 flex items-start gap-1.5">
                  <span className="mt-0.5 flex">
                    <ErrorIcon />
                  </span>
                  <span className="min-w-0">
                    We stopped, because this address no longer took what we
                    sent. Check that the other app is switched on, then start
                    again.
                  </span>
                </p>
              ) : null}
              <PressForm
                {...one}
                press={resumeApp}
                look="primary"
                show={app.pausedAt !== null}
                about={`app-${app.id}`}
                name={`Start again with ${host}`}
              >
                Start again
              </PressForm>
            </div>
            <Actions
              // A new secret clears what the last test said.
              key={app.secretAt}
              workspaceId={workspaceId}
              app={app}
              choices={choices}
              remove={remove}
              removing={removing}
            />
          </div>
        );
      })}
      <div className="bg-lv-surface border-lv-line rounded-app-lg flex flex-col gap-4 border p-5">
        {apps.length < most ? (
          <>
            <p className="text-lv-text-2 m-0">
              Form answers and sign-ups carry what people typed, so only add an
              app you trust. Events about sales never name the buyer.
            </p>
            <AddApp
              workspaceId={workspaceId}
              choices={choices}
              state={added}
              action={add}
              pending={adding}
            />
          </>
        ) : (
          <p className="m-0">
            A page can send to {most} addresses. Remove one to add another.
          </p>
        )}
      </div>
      {removed.failed ? <Said state={removed} /> : null}
      {added.made && seen !== added ? (
        <SecretOnce
          key={added.made.secret}
          {...added.made}
          onDone={(copied) => {
            setSeen(added);
            sayDone(toast, added, copied);
          }}
        />
      ) : null}
    </section>
  );
}
