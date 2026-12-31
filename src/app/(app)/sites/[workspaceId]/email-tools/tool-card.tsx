'use client';

import { useActionState, useEffect, useId, useRef, useState } from 'react';
import { ExternalIcon } from '@/components/app-icons';
import { Button } from '@/components/app-ui/button';
import { Checkbox } from '@/components/app-ui/choice';
import { ConfirmDialog } from '@/components/app-ui/dialog';
import { ErrorIcon, SelectField, TextField } from '@/components/app-ui/field';
import { StatusChip } from '@/components/app-ui/status';
import { useToast } from '@/components/app-ui/toast';
import { CopyAddress } from '@/components/copy-address';
import { LocalTime } from '@/components/local-time';
import type { ToolList } from '@/lib/email-tool-calls';
import {
  gaveUpWords,
  sendWords,
  type Standing,
  STANDING_WORDS,
  standingOf,
  stoppedWords,
  TOOL_HELP,
} from '@/lib/email-tool-help';
import { emailTool, type EmailToolId } from '@/lib/email-tool-words';
import type { EmailConnection } from '@/lib/email-tools';
import {
  addMyEmail,
  checkTool,
  disconnectTool,
  loadToolLists,
  pickToolList,
  saveToolKey,
  sendAllAgain,
  sendSignupAgain,
  type ToolState,
} from './actions';

const EMPTY: ToolState = {};

/** The presses on a card, each its own server action. */
const PRESSES = {
  key: saveToolKey,
  lists: loadToolLists,
  pick: pickToolList,
  check: checkTool,
  me: addMyEmail,
  again: sendAllAgain,
  disconnect: disconnectTool,
} as const;
type Press = keyof typeof PRESSES;
type CardState = ToolState & { press?: Press };

/**
 * One answer for the whole card, from whichever button was pressed: what's
 * open and what's said is always about the newest press.
 */
async function pressed(before: CardState, form: FormData): Promise<CardState> {
  const press = String(form.get('press')) as Press;
  return { ...(await PRESSES[press](before, form)), press };
}

const TONES: Record<Standing, 'fix' | 'info' | 'ok'> = {
  'needs-key': 'fix',
  'pick-list': 'info',
  'not-tried': 'info',
  working: 'ok',
  failed: 'fix',
};

/**
 * What came of a press, beside its button: it stays, so nobody has to catch
 * it, and a screen reader hears it.
 */
function Said({ state }: { state: ToolState }) {
  return (
    <div role="status" className="empty:hidden">
      {state.failed ? (
        <p
          data-tools-said="failed"
          className="text-lv-danger m-0 flex items-start gap-1.5"
        >
          <span className="mt-0.5 flex">
            <ErrorIcon />
          </span>
          <span className="min-w-0 wrap-anywhere">{state.failed}</span>
        </p>
      ) : state.said ? (
        <p data-tools-said="said" className="m-0 wrap-anywhere">
          <strong className="font-semibold">
            {state.detail && !state.said.endsWith('.')
              ? `${state.said}.`
              : state.said}
          </strong>
          {state.detail ? ` ${state.detail}` : ''}
        </p>
      ) : null}
    </div>
  );
}

/** What every form on a card sends along. */
function Hidden({
  workspaceId,
  tool,
  id,
  press,
}: {
  workspaceId: string;
  tool: EmailToolId;
  id?: string;
  press?: Press;
}) {
  return (
    <>
      <input type="hidden" name="workspaceId" value={workspaceId} />
      <input type="hidden" name="tool" value={tool} />
      {id ? <input type="hidden" name="id" value={id} /> : null}
      {press ? <input type="hidden" name="press" value={press} /> : null}
    </>
  );
}

interface FormProps {
  workspaceId: string;
  tool: EmailToolId;
  state: CardState;
  action: (form: FormData) => void;
  busy: boolean;
}

/** Where to find the key, and the box to paste it in. */
function KeyForm({ workspaceId, tool, state, action, busy }: FormProps) {
  const { name } = emailTool(tool);
  const { steps, link, note } = TOOL_HELP[tool];
  // Kept while the box is open, so a refusal doesn't empty it; gone with it.
  const [typed, setTyped] = useState('');
  return (
    <form action={action} data-tool-key className="flex flex-col gap-4">
      <Hidden workspaceId={workspaceId} tool={tool} press="key" />
      <div className="flex flex-col gap-2">
        <p className="m-0">
          A key lets Levuche add people to your list, without your password.
        </p>
        <ol className="m-0 flex list-decimal flex-col gap-1 ps-5">
          {steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
        <a
          href={link}
          target="_blank"
          rel="noopener"
          className="text-lv-link inline-flex items-center gap-1.5 self-start underline underline-offset-4"
        >
          See {name}’s own help on keys
          <ExternalIcon />
          <span className="sr-only">(opens in a new tab)</span>
        </a>
        {note ? <p className="text-lv-text-2 m-0">{note}</p> : null}
      </div>
      <TextField
        label={`Key from ${name}`}
        name="key"
        value={typed}
        onChange={(event) => setTyped(event.target.value)}
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        required
        maxLength={600}
        hint="We keep it locked away and never show it again."
        error={state.press === 'key' ? state.failed : undefined}
      />
      <Button
        type="submit"
        look="primary"
        loading={busy}
        disabled={busy}
        className="self-start"
      >
        Check the key
      </Button>
    </form>
  );
}

/** The tool's own lists, to pick the one new sign-ups join. */
function ListForm({
  workspaceId,
  tool,
  connection,
  lists,
  state,
  action,
  busy,
  onAgain,
}: FormProps & {
  connection: EmailConnection;
  lists: readonly ToolList[];
  onAgain: () => void;
}) {
  const { name } = emailTool(tool);
  const { list, aList, canAsk, asks } = TOOL_HELP[tool];
  const now = lists.some((one) => one.id === connection.listId)
    ? connection.listId!
    : lists.length === 1
      ? lists[0].id
      : '';
  if (!lists.length)
    return (
      <Button onClick={onAgain} loading={busy} disabled={busy}>
        Look again
      </Button>
    );
  return (
    <form action={action} data-tool-list className="flex flex-col gap-4">
      <Hidden
        workspaceId={workspaceId}
        tool={tool}
        id={connection.id}
        press="pick"
      />
      <SelectField
        label={`Which ${list} in ${name}`}
        name="list"
        defaultValue={now}
        required
        error={state.press === 'pick' ? state.failed : undefined}
      >
        <option value="">Choose {aList}</option>
        {lists.map((one) => (
          <option key={one.id} value={one.id}>
            {one.name}
          </option>
        ))}
      </SelectField>
      {canAsk ? (
        <Checkbox
          name="ask"
          value="yes"
          defaultChecked={connection.askToConfirm}
          label={`Ask people to confirm in ${name}`}
          hint={asks}
        />
      ) : (
        <p className="text-lv-text-2 text-app-small m-0">{asks}</p>
      )}
      <Button
        type="submit"
        look="primary"
        loading={busy}
        disabled={busy}
        className="self-start"
      >
        {connection.listId ? 'Save' : 'Start sending'}
      </Button>
    </form>
  );
}

/** Deletes the key and stops sending, behind a question. */
function Disconnect({
  workspaceId,
  tool,
  id,
  waiting,
  action,
  busy,
}: Omit<FormProps, 'state'> & { id: string; waiting: number }) {
  const own = useId().replace(/:/g, '');
  const ask = useRef<HTMLDialogElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const { name } = emailTool(tool);
  return (
    <>
      <form ref={form} action={action} data-tool-disconnect>
        <Hidden
          workspaceId={workspaceId}
          tool={tool}
          id={id}
          press="disconnect"
        />
      </form>
      <Button
        look="danger"
        aria-label={`Disconnect ${name}`}
        onClick={() => ask.current?.showModal()}
      >
        Disconnect
      </Button>
      <ConfirmDialog
        ref={ask}
        id={`disconnect-${own}`}
        title={`Disconnect ${name}?`}
        confirm="Disconnect"
        cancel="Keep it"
        danger
        busy={busy}
        onConfirm={() => form.current?.requestSubmit()}
      >
        <p className="m-0">
          Levuche deletes the key at once, and new sign-ups no longer go to{' '}
          {name}. People already there stay, and every sign-up stays under
          Answers.
        </p>
        {waiting ? (
          <p className="m-0">
            {waiting === 1
              ? 'One sign-up still waiting to go isn’t sent.'
              : `${waiting} sign-ups still waiting to go aren’t sent.`}
          </p>
        ) : null}
      </ConfirmDialog>
    </>
  );
}

/** What a connection is set to, and how it's doing. */
function Facts({
  tool,
  connection,
  standing,
}: {
  tool: EmailToolId;
  connection: EmailConnection;
  standing: Standing;
}) {
  const { list } = TOOL_HELP[tool];
  const { last } = connection;
  return (
    <div className="flex flex-col gap-2">
      {connection.listName ? (
        <p data-tool-goes className="m-0 wrap-anywhere">
          New sign-ups go to the {list}{' '}
          <strong className="font-semibold">{connection.listName}</strong>
          {connection.account ? `, in ${connection.account}` : ''}.
          {connection.askToConfirm ? ' They’re asked to confirm first.' : ''}
        </p>
      ) : connection.account ? (
        <p className="m-0 wrap-anywhere">
          The account is{' '}
          <strong className="font-semibold">{connection.account}</strong>.
        </p>
      ) : null}
      <p className="m-0 flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <span className="font-semibold">Key</span>
        <span className="font-mono" aria-hidden>
          ••••••••{connection.keyEnd}
        </span>
        <span className="sr-only">ends in {connection.keyEnd}</span>
        <span className="text-lv-text-2 text-app-small">
          added <LocalTime iso={connection.keyAt} />
        </span>
      </p>
      {last && (standing === 'working' || standing === 'failed') ? (
        <p className="text-lv-text-2 text-app-small m-0 wrap-anywhere">
          Last one <LocalTime iso={last.at} />:{' '}
          {sendWords(tool, last.state, last.outcome)}.
        </p>
      ) : null}
      {connection.failed ? (
        <p data-tool-gave-up className="m-0">
          {gaveUpWords(tool, connection.failed)}
        </p>
      ) : null}
      {connection.stoppedFor ? (
        <p
          data-tool-stopped={connection.stoppedFor}
          className="text-lv-danger m-0 flex items-start gap-1.5"
        >
          <span className="mt-0.5 flex">
            <ErrorIcon />
          </span>
          <span className="min-w-0">
            {stoppedWords(tool, connection.stoppedFor)} New sign-ups wait here
            meanwhile.
          </span>
        </p>
      ) : null}
    </div>
  );
}

/**
 * One tool: what it gets, and either Connect or the connection with all that
 * can be done to it. One thing is open at a time.
 */
export function ToolCard({
  workspaceId,
  tool,
  connection,
  may,
}: {
  workspaceId: string;
  tool: EmailToolId;
  connection: EmailConnection | null;
  /** Whether they may change it: without it the card only tells. */
  may: boolean;
}) {
  const [state, action, pending] = useActionState(pressed, EMPTY as CardState);
  // What the person opened or closed since the newest answer; that answer
  // says what is open otherwise.
  const [opened, setOpened] = useState<{
    at: CardState;
    what: 'key' | 'list' | null;
  } | null>(null);
  const [working, setWorking] = useState<Press | null>(null);
  const open = opened?.at === state ? opened.what : (state.open ?? null);
  const busy = (press: Press) => pending && working === press;
  const id = useId().replace(/:/g, '');
  const listForm = useRef<HTMLFormElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const toast = useToast();
  const { name } = emailTool(tool);
  const { list, aList } = TOOL_HELP[tool];
  const send = (form: FormData) => {
    setWorking(String(form.get('press')) as Press);
    action(form);
  };
  const loadLists = () => listForm.current?.requestSubmit();

  useEffect(() => {
    // What the check found stays beside its button; the rest leaves nothing
    // in place, so a toast says it, and the focus goes back to the card.
    if (!state.said || state.press === 'check' || state.press === 'me') return;
    toast.show(state.said, { detail: state.detail });
    heading.current?.focus();
  }, [state, toast]);

  const standing = connection ? standingOf(connection) : null;
  const form = { workspaceId, tool, state, action: send };
  const shownElsewhere =
    state.failed &&
    ((open === 'key' && state.press === 'key') ||
      (open === 'list' && state.press === 'pick'));

  return (
    <div
      data-tool={tool}
      data-tool-state={standing ?? 'off'}
      className="bg-lv-surface border-lv-line rounded-app-lg flex flex-col gap-4 border p-5"
    >
      <div className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <h3
            ref={heading}
            tabIndex={-1}
            className="text-app-body m-0 font-semibold outline-none"
          >
            {name}
          </h3>
          {standing ? (
            <StatusChip tone={TONES[standing]}>
              {STANDING_WORDS[standing]}
            </StatusChip>
          ) : null}
        </div>
        <p className="text-lv-text-2 m-0">
          Gets each new sign-up’s email address, for {aList} you choose.
        </p>
      </div>

      {connection && standing ? (
        <Facts tool={tool} connection={connection} standing={standing} />
      ) : null}

      {may ? (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-start gap-2">
            {connection ? (
              <>
                {connection.listId &&
                (connection.stoppedFor ?? 'key') === 'key' ? (
                  <form action={send}>
                    <Hidden
                      workspaceId={workspaceId}
                      tool={tool}
                      id={connection.id}
                      press="check"
                    />
                    <Button
                      type="submit"
                      loading={busy('check')}
                      disabled={pending}
                      aria-label={`Check the connection to ${name}`}
                    >
                      Check the connection
                    </Button>
                  </form>
                ) : null}
                {connection.listId && !connection.stoppedFor ? (
                  <form action={send}>
                    <Hidden
                      workspaceId={workspaceId}
                      tool={tool}
                      id={connection.id}
                      press="me"
                    />
                    <Button
                      type="submit"
                      loading={busy('me')}
                      disabled={pending}
                      aria-label={`Add my email to ${name} as a test`}
                    >
                      Add my email
                    </Button>
                  </form>
                ) : null}
                {connection.failed &&
                standing !== 'needs-key' &&
                standing !== 'pick-list' ? (
                  <form action={send}>
                    <Hidden
                      workspaceId={workspaceId}
                      tool={tool}
                      id={connection.id}
                      press="again"
                    />
                    <Button
                      type="submit"
                      loading={busy('again')}
                      disabled={pending}
                      aria-label={`Send all again to ${name}`}
                    >
                      Send all again
                    </Button>
                  </form>
                ) : null}
                {standing === 'needs-key' ? null : (
                  <form ref={listForm} action={send}>
                    <Hidden
                      workspaceId={workspaceId}
                      tool={tool}
                      id={connection.id}
                      press="lists"
                    />
                    <Button
                      type="submit"
                      look={
                        standing === 'pick-list' && open !== 'list'
                          ? 'primary'
                          : 'secondary'
                      }
                      loading={busy('lists')}
                      disabled={pending}
                      aria-label={
                        connection.listId
                          ? `Change ${list} in ${name}`
                          : `Choose ${aList} in ${name}`
                      }
                    >
                      {connection.listId ? `Change ${list}` : `Choose ${aList}`}
                    </Button>
                  </form>
                )}
              </>
            ) : null}
            <Button
              look={standing === 'needs-key' ? 'primary' : 'secondary'}
              aria-expanded={open === 'key'}
              aria-controls={open === 'key' ? `panel-${id}` : undefined}
              aria-label={
                standing === null
                  ? `Connect ${name}`
                  : standing === 'needs-key'
                    ? `Connect again to ${name}`
                    : `Use a new key for ${name}`
              }
              disabled={pending}
              onClick={() =>
                setOpened({ at: state, what: open === 'key' ? null : 'key' })
              }
            >
              {standing === null
                ? 'Connect'
                : standing === 'needs-key'
                  ? 'Connect again'
                  : 'Use a new key'}
            </Button>
            {connection ? (
              <Disconnect
                workspaceId={workspaceId}
                tool={tool}
                id={connection.id}
                waiting={connection.waiting}
                action={send}
                busy={busy('disconnect')}
              />
            ) : null}
          </div>
          {/* A field shows its problem in place, which a screen reader
              doesn't hear by itself. Always here, so it's heard when it
              changes. */}
          <p role="status" data-tool-heard className="sr-only">
            {busy('key')
              ? `Checking the key with ${name}`
              : !pending && shownElsewhere
                ? state.failed
                : ''}
          </p>
          {pending || shownElsewhere ? null : (
            <Said
              state={
                state.failed ||
                state.press === 'check' ||
                state.press === 'me' ||
                open === 'list'
                  ? state
                  : EMPTY
              }
            />
          )}
          {open ? (
            <div
              id={`panel-${id}`}
              className="border-lv-line flex flex-col gap-4 border-t pt-4"
            >
              {open === 'key' ? (
                <KeyForm {...form} busy={busy('key')} />
              ) : connection ? (
                <ListForm
                  key={state.lists?.map((one) => one.id).join()}
                  {...form}
                  connection={connection}
                  lists={state.lists ?? []}
                  busy={busy('pick') || busy('lists')}
                  onAgain={loadLists}
                />
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** The ready sentence for a tool, for the owner's own privacy policy. */
export function PolicySentence({ tool }: { tool: EmailToolId }) {
  const { name, sentence, privacyUrl } = emailTool(tool);
  const text = `${sentence} Its privacy policy is at ${privacyUrl}.`;
  return (
    <div
      data-policy-sentence={tool}
      className="bg-lv-surface-2 rounded-app-md flex flex-col items-start gap-3 p-4"
    >
      <p className="m-0 wrap-anywhere select-all">{text}</p>
      <CopyAddress address="" url={text} label={`Copy the words on ${name}`} />
    </div>
  );
}

/**
 * Sends one that was given up on again, in the list of what went. It stays
 * on the page unseen (`show`), or its message would go with it: a toast says
 * that it worked, and the focus moves to what it acted on.
 */
export function SendAgain({
  workspaceId,
  id,
  tool,
  show,
}: {
  workspaceId: string;
  id: string;
  tool: EmailToolId;
  show: boolean;
}) {
  const [state, action, pending] = useActionState(sendSignupAgain, EMPTY);
  const toast = useToast();
  useEffect(() => {
    if (!state.said) return;
    toast.show(state.said, { detail: state.detail });
    document.getElementById(`send-${id}`)?.focus();
  }, [state, toast, id]);
  return (
    <>
      {show ? (
        <form action={action} className="self-start">
          <Hidden workspaceId={workspaceId} tool={tool} id={id} />
          <Button
            type="submit"
            loading={pending}
            disabled={pending}
            aria-label={`Send again to ${emailTool(tool).name}`}
          >
            Send again
          </Button>
        </form>
      ) : null}
      {state.failed && !pending ? <Said state={state} /> : null}
    </>
  );
}
