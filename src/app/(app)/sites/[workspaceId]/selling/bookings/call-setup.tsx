'use client';

import {
  calendarSyncReturnFromUrl,
  meetingLinkProblem,
  withoutCalendarSyncReturn,
} from '@buildbase/sdk';
import { useCalendarSync } from '@buildbase/sdk/react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Banner } from '@/components/app-ui/banner';
import { Button } from '@/components/app-ui/button';
import { Card } from '@/components/app-ui/card';
import { Radio, Switch } from '@/components/app-ui/choice';
import { ConfirmDialog } from '@/components/app-ui/dialog';
import { TextField } from '@/components/app-ui/field';
import { Skeleton } from '@/components/app-ui/loading';
import {
  type CallProvider,
  type CallSetup,
  CALENDARS,
  canMake,
  type ConnectAnswer,
  givesLink,
  type Meeting,
  MEETING_NEEDS,
  MEETINGS,
  readCallSetup,
} from '@/lib/selling/call-links';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';

const WORDS = CREATOR_SELLING_WORDS.bookings.setup;
const heading = 'text-app-heading text-lv-text m-0 font-semibold';

type Sync = ReturnType<typeof useCalendarSync>;
type CalendarChange = Parameters<Sync['update']>[1];

/**
 * Bookings' own settings for every call (#265): the calendar whose busy
 * times buyers never see, and how each call gets its link. Buildbase keeps
 * the connection and checks `sell` again on every change; a calendar can be
 * connected only once Levuche's own app with that company is set up there
 * (`available`), so nothing is offered that can't be pressed.
 */
export function CallSetupCards({ workspaceId }: { workspaceId: string }) {
  const sync = useCalendarSync(workspaceId);
  const [answer, setAnswer] = useState<ConnectAnswer | null>(null);
  // Back from the calendar's own page: said once, then off the address, so
  // a reload or a shared link doesn't say it again.
  useEffect(() => {
    const came = calendarSyncReturnFromUrl(window.location.href);
    if (!came) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the address is only readable here
    setAnswer(came);
    window.history.replaceState(
      null,
      '',
      withoutCalendarSyncReturn(window.location.href)
    );
  }, []);
  // Once it has failed, Try again keeps its card, and turns on the button.
  const [failed, setFailed] = useState(false);
  const setup = readCallSetup(sync.data);
  if (!setup && !failed && (sync.error || (sync.data && !sync.loading)))
    setFailed(true);
  if (!setup)
    return failed ? (
      <Card data-call-setup="error" className="flex flex-col gap-3">
        <h3 className={heading}>{WORDS.meeting.title}</h3>
        <p role="alert" className="m-0">
          {WORDS.cantLoad}
        </p>
        <div>
          <Button loading={sync.loading} onClick={() => void sync.refetch()}>
            {WORDS.retry}
          </Button>
        </div>
      </Card>
    ) : (
      <Card data-call-setup="loading" aria-busy>
        <Skeleton className="h-5 w-40" />
        <Skeleton className="mt-3 h-4 w-72 max-w-full" />
        <Skeleton className="mt-3 h-4 w-56 max-w-full" />
      </Card>
    );
  return (
    <div data-call-setup="ready" className="flex min-w-0 flex-col gap-4">
      {answer ? (
        <Banner
          tone={answer === 'connected' ? 'ok' : 'warn'}
          title={WORDS.answer[answer]}
        />
      ) : null}
      {sync.actionError ? <Banner tone="err" title={sync.actionError} /> : null}
      <CalendarCard sync={sync} setup={setup} />
      <MeetingCard sync={sync} setup={setup} />
    </div>
  );
}

/** One account: connect it, or what it does and Disconnect. */
function Account({
  sync,
  setup,
  provider,
}: {
  sync: Sync;
  setup: CallSetup;
  provider: CallProvider;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  // What was just pressed, so it shows at once and not when it's saved.
  const [connecting, setConnecting] = useState(false);
  const [flipped, setFlipped] = useState<CalendarChange>({});
  const name = WORDS.names[provider];
  // Stays on while the browser leaves for the calendar's own page.
  const connect = async () => {
    setConnecting(true);
    if (!(await sync.connect(provider))) setConnecting(false);
  };
  // Back from there with the browser's Back button: the page as it was left.
  useEffect(() => {
    const back = (event: PageTransitionEvent) => {
      if (event.persisted) setConnecting(false);
    };
    window.addEventListener('pageshow', back);
    return () => window.removeEventListener('pageshow', back);
  }, []);
  const flip = async (change: CalendarChange) => {
    setFlipped(change);
    await sync.update(provider, change);
    setFlipped({});
  };
  const own = sync.data?.connections.find((one) => one.provider === provider);
  if (!own)
    return setup.available[provider] ? (
      <div>
        <Button
          disabled={sync.pending && !connecting}
          loading={connecting}
          onClick={() => void connect()}
          data-connect={provider}
        >
          {WORDS.connect(name)}
        </Button>
      </div>
    ) : null;
  const broken = own.status !== 'active';
  return (
    <div data-connected={provider} className="flex flex-col gap-3">
      <p className="m-0">{WORDS.connected(name, own.accountEmail)}</p>
      {broken ? (
        <p role="alert" className="m-0 font-semibold" data-connection-broken>
          {provider === 'zoom' ? WORDS.brokenZoom : WORDS.broken(name)}
        </p>
      ) : provider === 'zoom' ? null : (
        <>
          <Switch
            label={WORDS.busy}
            hint={WORDS.busyHint}
            checked={flipped.readBusy ?? own.readBusy}
            disabled={sync.pending}
            onChange={(event) => void flip({ readBusy: event.target.checked })}
          />
          <Switch
            label={WORDS.write}
            checked={flipped.writeEvents ?? own.writeEvents}
            disabled={sync.pending}
            onChange={(event) =>
              void flip({ writeEvents: event.target.checked })
            }
          />
        </>
      )}
      <div className="flex flex-wrap gap-2">
        {broken && setup.available[provider] ? (
          <Button
            disabled={sync.pending && !connecting}
            loading={connecting}
            onClick={() => void connect()}
          >
            {WORDS.again}
          </Button>
        ) : null}
        <Button
          look="ghost"
          disabled={sync.pending}
          onClick={() => dialog.current?.showModal()}
        >
          {WORDS.disconnect(name)}
        </Button>
      </div>
      <ConfirmDialog
        ref={dialog}
        id={`disconnect-${provider}`}
        title={WORDS.disconnectTitle(name)}
        confirm={WORDS.disconnect(name)}
        busy={sync.pending}
        onConfirm={async () => {
          await sync.disconnect(provider);
          dialog.current?.close();
        }}
      >
        <p className="m-0">
          {provider === 'zoom' ? WORDS.disconnectZoom : WORDS.disconnectLine}
        </p>
      </ConfirmDialog>
    </div>
  );
}

/** The creator's calendar: one at a time, Google's or Outlook's. */
function CalendarCard({ sync, setup }: { sync: Sync; setup: CallSetup }) {
  const has = (one: CallProvider) =>
    sync.data?.connections.some((own) => own.provider === one);
  const connected = CALENDARS.filter(has);
  const shown = connected.length
    ? connected
    : CALENDARS.filter((one) => setup.available[one]);
  if (!shown.length) return null;
  return (
    <Card data-call-calendar className="flex flex-col gap-3">
      <h3 className={heading}>{WORDS.title}</h3>
      <p className="text-lv-text-2 m-0">{WORDS.lead}</p>
      {shown.map((provider) => (
        <Account key={provider} sync={sync} setup={setup} provider={provider} />
      ))}
    </Card>
  );
}

/** How each booked call gets its link. */
function MeetingCard({ sync, setup }: { sync: Sync; setup: CallSetup }) {
  const M = WORDS.meeting;
  const [choice, setChoice] = useState<Meeting>(setup.meeting.provider);
  const [link, setLink] = useState(setup.meeting.linkUrl ?? '');
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  // The form follows what is saved now, and still says Saved.
  const [from, setFrom] = useState(setup.meeting);
  if (
    from.provider !== setup.meeting.provider ||
    from.linkUrl !== setup.meeting.linkUrl
  ) {
    setFrom(setup.meeting);
    setChoice(setup.meeting.provider);
    setLink(setup.meeting.linkUrl ?? '');
  }
  // A way that Levuche doesn't offer now shows only while it's the one kept.
  const choices = MEETINGS.filter((one) => {
    const needs = MEETING_NEEDS[one];
    return !needs || setup.available[needs] || setup.meeting.provider === one;
  });
  const zoomIsOn = sync.data?.connections.some(
    (one) => one.provider === 'zoom'
  );
  async function save(event: FormEvent) {
    event.preventDefault();
    const url = link.trim();
    if (choice === 'link' && !url) return setError(M.missing);
    if (choice !== 'none' && url && meetingLinkProblem(url))
      return setError(M.wrong);
    setError(null);
    // The link is kept with "Each call has its own", to switch back to.
    const keeps = url && !meetingLinkProblem(url) ? url : null;
    if (await sync.saveMeeting({ provider: choice, linkUrl: keeps }))
      setSaved(true);
  }
  const changed =
    choice !== setup.meeting.provider ||
    link.trim() !== (setup.meeting.linkUrl ?? '');
  const stopped = setup.meeting.provider !== 'none' && !givesLink(setup);
  return (
    <Card data-call-meeting={setup.meeting.provider}>
      <form
        onSubmit={(event) => void save(event)}
        noValidate
        className="flex flex-col gap-3"
      >
        <h3 className={heading}>{M.title}</h3>
        <p className="text-lv-text-2 m-0">{M.lead}</p>
        {stopped ? (
          <p role="alert" className="m-0 font-semibold" data-call-no-links>
            {M.stopped}
          </p>
        ) : null}
        <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
          <legend className="sr-only">{M.title}</legend>
          {choices.map((one) => {
            const can = canMake(setup, one);
            return (
              <Radio
                key={one}
                name="meeting"
                value={one}
                checked={choice === one}
                disabled={sync.pending || (!can && choice !== one)}
                onChange={() => {
                  setChoice(one);
                  setError(null);
                  setSaved(false);
                }}
                label={M.choices[one].label}
                hint={can ? M.choices[one].hint : M.choices[one].first}
              />
            );
          })}
        </fieldset>
        {choice === 'none' ? null : (
          <TextField
            label={choice === 'link' ? M.link : M.backup}
            optional={choice !== 'link'}
            hint={choice === 'link' ? undefined : M.backupHint}
            type="url"
            inputMode="url"
            autoComplete="off"
            value={link}
            error={error ?? undefined}
            disabled={sync.pending}
            onChange={(event) => {
              setLink(event.target.value);
              setError(null);
              setSaved(false);
            }}
          />
        )}
        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="submit"
            disabled={!changed || sync.pending}
            loading={sync.pending && changed}
          >
            {M.save}
          </Button>
          <span role="status" className="text-lv-text-2">
            {saved && !changed ? M.saved : ''}
          </span>
        </div>
      </form>
      {setup.available.zoom || zoomIsOn ? (
        <div className="border-lv-line mt-4 border-t pt-4">
          <Account sync={sync} setup={setup} provider="zoom" />
        </div>
      ) : null}
    </Card>
  );
}
