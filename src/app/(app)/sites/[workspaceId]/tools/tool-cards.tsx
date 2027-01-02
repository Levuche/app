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
import { Checkbox } from '@/components/app-ui/choice';
import { ConfirmDialog } from '@/components/app-ui/dialog';
import { ErrorIcon, TextField } from '@/components/app-ui/field';
import { StatusChip } from '@/components/app-ui/status';
import { useToast } from '@/components/app-ui/toast';
import { CopyAddress } from '@/components/copy-address';
import { buttonClasses } from '@/lib/button';
import { LocalTime } from '@/components/local-time';
import { type ToolName, TOOLS } from '@/lib/page-tools';
import {
  makeTestLink,
  removeTool,
  saveTool,
  stopTestLink,
  type ToolState,
  turnTool,
  wishForTools,
} from './actions';

const EMPTY: ToolState = {};

/** A tool as its card shows it. */
export interface ToolView {
  tool: ToolName;
  /** Null when it isn't added. */
  saved: {
    value: string;
    on: boolean;
    addedAt: string;
    /** Who added it; null for someone who's no longer on the team. */
    by: string | null;
  } | null;
  /** The Levuche team stopped it, for every page or this one. */
  stopped: boolean;
}

/** Says what a press did in a toast: its card may have changed or gone. */
function useSaid(state: ToolState) {
  const toast = useToast();
  useEffect(() => {
    if (state.said) toast.show(state.said, { detail: state.detail });
  }, [state, toast]);
}

/** Why a press did nothing, beside its button, where it stays. */
function Failed({ state }: { state: ToolState }) {
  return (
    <div role="status" className="empty:hidden">
      {state.failed ? (
        <p
          data-tool-said="failed"
          className="text-lv-danger m-0 flex items-start gap-1.5"
        >
          <span className="mt-0.5 flex">
            <ErrorIcon />
          </span>
          <span className="min-w-0 wrap-anywhere">{state.failed}</span>
        </p>
      ) : null}
    </div>
  );
}

function Hidden({
  workspaceId,
  tool,
  children,
}: {
  workspaceId: string;
  tool: ToolName;
  children?: ReactNode;
}) {
  return (
    <>
      <input type="hidden" name="workspaceId" value={workspaceId} />
      <input type="hidden" name="tool" value={tool} />
      {children}
    </>
  );
}

/** The box for a tool's ID, with where to find it. */
function IdForm({
  workspaceId,
  view: { tool, saved },
  state,
  action,
  pending,
  onCancel,
}: {
  workspaceId: string;
  view: ToolView;
  state: ToolState;
  action: (form: FormData) => void;
  pending: boolean;
  onCancel: () => void;
}) {
  const { name, idName, where, example, know, sure } = TOOLS[tool];
  return (
    <form
      action={action}
      data-tool-form={tool}
      aria-label={`${name} ${idName}`}
      className="flex flex-col gap-4"
    >
      <Hidden workspaceId={workspaceId} tool={tool} />
      <TextField
        label={idName}
        name="value"
        // It opens because they pressed Set up or Change ID: this is next.
        autoFocus
        defaultValue={state.value ?? saved?.value ?? ''}
        placeholder={example}
        hint={`${where} You can paste the ID, or all the code they give you: Levuche keeps only the ID.`}
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        maxLength={10_000}
        error={state.fix === 'value' ? state.failed : undefined}
      />
      {know ? <p className="m-0">{know}</p> : null}
      {sure ? (
        <div className="flex flex-col gap-1">
          <Checkbox name="sure" value="yes" label={sure} />
          {state.fix === 'sure' ? <Failed state={state} /> : null}
        </div>
      ) : null}
      {state.failed && !state.fix ? <Failed state={state} /> : null}
      <div className="flex flex-wrap gap-2">
        <Button
          type="submit"
          look="primary"
          loading={pending}
          disabled={pending}
        >
          {saved ? 'Save ID' : 'Turn on'}
        </Button>
        <Button onClick={onCancel} disabled={pending}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function Standing({ view, ready }: { view: ToolView; ready: boolean }) {
  if (!view.saved) return null;
  if (view.stopped)
    return <StatusChip tone="fix">Stopped by Levuche</StatusChip>;
  if (!view.saved.on) return <StatusChip>Off</StatusChip>;
  return ready ? (
    <StatusChip tone="ok">On</StatusChip>
  ) : (
    <StatusChip tone="info">Waiting for your domain</StatusChip>
  );
}

/** On or off, in one press; the ID stays. */
function Turn({
  workspaceId,
  view: { tool, saved },
}: {
  workspaceId: string;
  view: ToolView;
}) {
  const [state, action, pending] = useActionState(turnTool, EMPTY);
  useSaid(state);
  if (!saved) return null;
  return (
    <form action={action} className="flex flex-col gap-2">
      <Hidden workspaceId={workspaceId} tool={tool}>
        <input type="hidden" name="on" value={saved.on ? 'no' : 'yes'} />
      </Hidden>
      <Button
        type="submit"
        look={saved.on ? 'secondary' : 'primary'}
        loading={pending}
        disabled={pending}
        aria-label={`Turn ${saved.on ? 'off' : 'on'} ${TOOLS[tool].name}`}
      >
        {saved.on ? 'Turn off' : 'Turn on'}
      </Button>
      {pending ? null : <Failed state={state} />}
    </form>
  );
}

function Remove({
  workspaceId,
  tool,
  action,
  pending,
}: {
  workspaceId: string;
  tool: ToolName;
  action: (form: FormData) => void;
  pending: boolean;
}) {
  const ask = useRef<HTMLDialogElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const { name } = TOOLS[tool];
  return (
    <>
      <form ref={form} action={action} hidden>
        <Hidden workspaceId={workspaceId} tool={tool} />
      </form>
      <Button
        look="quiet"
        aria-label={`Remove ${name}`}
        disabled={pending}
        onClick={() => ask.current?.showModal()}
      >
        Remove
      </Button>
      <ConfirmDialog
        ref={ask}
        id={`remove-${tool}`}
        title={`Remove ${name}?`}
        confirm="Remove"
        cancel="Keep it"
        danger
        busy={pending}
        onConfirm={() => form.current?.requestSubmit()}
      >
        <p className="m-0">
          Your page stops loading it, and Levuche forgets its ID. What it has
          already counted stays in your account there. To stop it for a while,
          turn it off instead.
        </p>
      </ConfirmDialog>
    </>
  );
}

/** One tool: what it does, how it stands, and what can be done with it. */
function ToolCard({
  workspaceId,
  view,
  ready,
  may,
  remove,
  removing,
}: {
  workspaceId: string;
  view: ToolView;
  /** Its page has its own domain, live. */
  ready: boolean;
  may: boolean;
  remove: (form: FormData) => void;
  removing: boolean;
}) {
  const { tool, saved } = view;
  const { name, does, check, know, idName, asks } = TOOLS[tool];
  const [state, action, pending] = useActionState(saveTool, EMPTY);
  // What was said when it was opened: saving says something new and closes it.
  const [openAt, setOpenAt] = useState<ToolState | null>(null);
  const open = openAt !== null && !(state.said && state !== openAt);
  const heading = useId();
  const panel = useId();
  useSaid(state);
  useEffect(() => {
    if (state.said) document.getElementById(heading)?.focus();
  }, [state, heading]);
  const toggle = () => {
    setOpenAt(open ? null : state);
    // Cancel goes away with the form, so the keyboard stays on this tool.
    if (open) document.getElementById(heading)?.focus();
  };
  return (
    <li
      data-tool={tool}
      data-tool-state={
        !saved ? 'none' : view.stopped ? 'stopped' : saved.on ? 'on' : 'off'
      }
      aria-labelledby={heading}
      className="bg-lv-surface border-lv-line rounded-app-lg flex flex-col gap-4 border p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-1 basis-60 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3
              id={heading}
              tabIndex={-1}
              className="text-app-body m-0 font-semibold outline-none"
            >
              {name}
            </h3>
            <Standing view={view} ready={ready} />
          </div>
          <p className="text-lv-text-2 m-0">{does}</p>
        </div>
        {may && !saved && !open ? (
          <Button
            aria-label={`Set up ${name}`}
            aria-expanded={false}
            onClick={toggle}
          >
            Set up
          </Button>
        ) : null}
      </div>
      {saved ? (
        <div className="flex flex-col gap-1">
          <p className="m-0 flex flex-wrap items-baseline gap-x-2">
            <span className="font-semibold">{idName}</span>
            <span data-tool-id className="font-mono break-all">
              {saved.value}
            </span>
          </p>
          <p className="text-lv-text-2 text-app-small m-0">
            {saved.by
              ? `Added by ${saved.by}, `
              : 'Added by someone who’s no longer on your team, '}
            <LocalTime iso={saved.addedAt} />
          </p>
          {saved.by ? null : (
            <p className="m-0">
              Check that this ID is yours. If it isn’t, change it or remove it.
            </p>
          )}
          {view.stopped ? (
            <p className="m-0">
              Levuche has stopped this tool for now, so your page doesn’t load
              it. It comes back by itself when we start it again.
            </p>
          ) : null}
        </div>
      ) : null}
      {may && open ? (
        <div id={panel}>
          <IdForm
            workspaceId={workspaceId}
            view={view}
            state={state === openAt ? EMPTY : state}
            action={action}
            pending={pending}
            onCancel={toggle}
          />
        </div>
      ) : null}
      {saved && !open ? (
        <>
          <details>
            <summary className="min-h-6 cursor-pointer font-semibold">
              Check that it works
            </summary>
            <div className="flex flex-col gap-2 pt-2">
              <p className="m-0">{check}</p>
              {asks ? (
                <p className="m-0">
                  It only counts visitors who say yes, so it shows fewer visits
                  than your Stats in Levuche.
                </p>
              ) : null}
              {know ? <p className="m-0">{know}</p> : null}
            </div>
          </details>
          {may ? (
            <div className="border-lv-line flex flex-wrap items-start gap-2 border-t pt-4">
              <Turn workspaceId={workspaceId} view={view} />
              <Button aria-label={`Change ID for ${name}`} onClick={toggle}>
                Change ID
              </Button>
              <Remove
                workspaceId={workspaceId}
                tool={tool}
                action={remove}
                pending={removing}
              />
            </div>
          ) : null}
        </>
      ) : null}
    </li>
  );
}

/**
 * The tools by what they're for. What's said once a card is back to how it
 * was (removed) is held here.
 */
export function ToolCards({
  workspaceId,
  groups,
  ready,
  may,
}: {
  workspaceId: string;
  groups: readonly { title: string; tools: readonly ToolView[] }[];
  ready: boolean;
  may: boolean;
}) {
  const [removed, remove, removing] = useActionState(removeTool, EMPTY);
  useSaid(removed);
  const first = useRef<HTMLDivElement>(null);
  // The button that was pressed is gone with what it removed.
  useEffect(() => {
    if (removed.said) first.current?.focus();
  }, [removed]);
  return (
    <div
      ref={first}
      tabIndex={-1}
      data-tools
      className="flex max-w-180 flex-col gap-6 outline-none"
    >
      {removed.failed ? <Failed state={removed} /> : null}
      {groups.map(({ title, tools }) => (
        <section key={title} aria-label={title} className="flex flex-col gap-3">
          <h2 className="text-app-title text-lv-text m-0 font-semibold">
            {title}
          </h2>
          <ul className="m-0 flex list-none flex-col gap-3 p-0">
            {tools.map((view) => (
              <ToolCard
                // The same card before and after it's added: it holds what's
                // said about it, and where the focus goes.
                key={view.tool}
                workspaceId={workspaceId}
                view={view}
                ready={ready}
                may={may}
                remove={remove}
                removing={removing}
              />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

/** Asks for tools without a domain, once a page. */
export function Wish({
  workspaceId,
  wished,
}: {
  workspaceId: string;
  wished: boolean;
}) {
  const [state, action, pending] = useActionState(wishForTools, EMPTY);
  useSaid(state);
  if (wished)
    return (
      <p role="status" className="text-lv-text-2 m-0">
        You’ve told us you’d like tools without a domain. Thanks.
      </p>
    );
  return (
    <form action={action} className="flex flex-col items-start gap-2">
      <input type="hidden" name="workspaceId" value={workspaceId} />
      <Button type="submit" look="quiet" loading={pending} disabled={pending}>
        I want this without a domain
      </Button>
      <Failed state={state} />
    </form>
  );
}

/**
 * Trying the tools before the page has a domain: a link to a test page where
 * they run, for a day. What's said is held here, over both of its states.
 */
export function TestLink({
  workspaceId,
  link,
}: {
  workspaceId: string;
  link: { href: string; left: string } | null;
}) {
  const [made, make, making] = useActionState(makeTestLink, EMPTY);
  const [stopped, stop, stopping] = useActionState(stopTestLink, EMPTY);
  useSaid(made);
  useSaid(stopped);
  const heading = useRef<HTMLHeadingElement>(null);
  // The button that was pressed gives way to the link, or the other way.
  useEffect(() => {
    if (made.said || stopped.said) heading.current?.focus();
  }, [made, stopped]);
  const busy = making || stopping;
  return (
    <section
      data-tools-test={link ? 'on' : 'off'}
      aria-labelledby="test-heading"
      className="bg-lv-surface border-lv-line rounded-app-lg flex max-w-180 flex-col items-start gap-4 border p-5"
    >
      <h2
        ref={heading}
        id="test-heading"
        tabIndex={-1}
        className="text-app-title text-lv-text m-0 font-semibold outline-none"
      >
        Try them first, free
      </h2>
      <p className="m-0">
        Open a test page with your tools running, before you buy anything. It’s
        your page as it is now, and only people with the link see it.
      </p>
      {link ? (
        <>
          <p
            data-test-link
            className="bg-lv-surface-2 rounded-app-md m-0 w-full p-3 font-mono wrap-anywhere"
          >
            {link.href}
          </p>
          <p className="text-lv-text-2 text-app-small m-0">
            Works for {link.left}.
          </p>
          <div className="flex flex-wrap gap-2">
            <a
              href={link.href}
              target="_blank"
              rel="noreferrer"
              className={buttonClasses('primary')}
            >
              Open the test page
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
            <CopyAddress
              address=""
              url={link.href}
              label="Copy the test link"
            />
            <form action={stop}>
              <input type="hidden" name="workspaceId" value={workspaceId} />
              <Button
                type="submit"
                look="quiet"
                loading={stopping}
                disabled={busy}
              >
                Stop the link
              </Button>
            </form>
          </div>
          <Failed state={stopped} />
        </>
      ) : (
        <form action={make} className="flex flex-col items-start gap-2">
          <input type="hidden" name="workspaceId" value={workspaceId} />
          <Button type="submit" look="primary" loading={making} disabled={busy}>
            Make a test link
          </Button>
          <Failed state={made} />
        </form>
      )}
    </section>
  );
}
