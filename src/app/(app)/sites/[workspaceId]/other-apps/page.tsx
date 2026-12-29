import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { LocalTime } from '@/components/local-time';
import { Allowed } from '@/components/role-notice';
import {
  type EventSend,
  EVENTS,
  eventAddresses,
  type EventName,
  eventSendsOn,
  isEventName,
  KEEP_SENDS_DAYS,
  MAX_ADDRESSES,
} from '@/lib/event-sends';
import { database, getSite } from '@/lib/sites';
import {
  AddApp,
  ChangeApp,
  type EventChoice,
  ResumeApp,
  SendAgain,
  TestApp,
} from './app-forms';

type Props = { params: Promise<{ workspaceId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { site } = await getSite((await params).workspaceId);
  return { title: `Other apps for ${site.name}` };
}

const CHOICES: EventChoice[] = Object.entries(EVENTS).map(([name, words]) => ({
  name,
  words,
}));

const hostOf = (url: string) => new URL(url).hostname;

/** How one send stands, in words. */
function standing({ state, answer }: EventSend) {
  if (state === 'sent') return 'Sent';
  if (state === 'gone') return 'Not sent, because what it was about is deleted';
  const why = answer
    ? `the other app answered ${answer}`
    : 'the other app didn’t answer';
  if (state === 'failed') return `Not sent: ${why}`;
  return answer === null ? 'On its way' : `Trying again: ${why}`;
}

/**
 * The other apps a page sends its events to (src/lib/event-sends.ts), on its
 * own screen under Settings: add an address, choose what it gets, test it and
 * see what went. The owner and admins only (`sendEvents`): an address can
 * carry who sent it, and what visitors wrote goes there.
 */
export default async function OtherAppsPage({ params }: Props) {
  const { workspaceId } = await params;
  const access = await getSite(workspaceId);
  if (!eventSendsOn()) notFound();
  const { site, allows } = access;
  const may = allows('sendEvents');
  const store = eventAddresses(await database(), site.id);
  const [addresses, sends] = may
    ? await Promise.all([store.list(), store.sends()])
    : [[], []];
  const hosts = new Map(addresses.map(({ id, url }) => [id, hostOf(url)]));

  return (
    <main className="font-app max-w-app-content mx-auto flex w-full flex-1 flex-col gap-6 p-4 md:p-6">
      <div className="flex max-w-180 flex-col gap-2">
        <Link
          href={`/sites/${workspaceId}/settings`}
          className="text-app-small self-start font-semibold underline"
        >
          Back to Settings
        </Link>
        <h1 className="font-app-display text-app-display text-lv-text m-0 font-semibold">
          Send events to other apps
        </h1>
        <p className="m-0">
          When something happens on your page, Levuche can tell another app,
          such as Zapier, Make or one of your own.
          {/* words-ok: webhook. It’s what Zapier and Make call it on their own screens. */}{' '}
          In that app, choose to start with a webhook. It gives you an address
          to paste here.
        </p>
      </div>
      <Allowed access={access} action="sendEvents">
        <section
          data-apps
          aria-labelledby="apps-heading"
          className="flex max-w-180 flex-col gap-4"
        >
          <h2
            id="apps-heading"
            className="text-app-title text-lv-text m-0 font-semibold"
          >
            Where events go
          </h2>
          {addresses.map((one) => (
            <div
              key={one.id}
              data-app={one.pausedAt ? 'stopped' : 'on'}
              className="bg-lv-surface border-lv-line rounded-app-lg flex flex-col gap-3 border p-5"
            >
              <h3 className="text-app-body m-0 font-semibold break-all">
                {hostOf(one.url)}
              </h3>
              <p className="text-lv-text-2 m-0 break-all">{one.url}</p>
              <p className="m-0">
                {one.events.map((name) => EVENTS[name]).join('. ')}.
              </p>
              {one.pausedAt ? (
                <>
                  <p className="text-lv-danger m-0 font-semibold">
                    Stopped, because this address no longer took what we sent.
                    Check the other app is switched on, then start again.
                  </p>
                  <ResumeApp
                    workspaceId={workspaceId}
                    id={one.id}
                    host={hostOf(one.url)}
                  />
                </>
              ) : (
                <TestApp
                  workspaceId={workspaceId}
                  id={one.id}
                  host={hostOf(one.url)}
                />
              )}
              <ChangeApp
                workspaceId={workspaceId}
                id={one.id}
                host={hostOf(one.url)}
                choices={CHOICES}
                picked={one.events}
              />
            </div>
          ))}
          <div className="bg-lv-surface border-lv-line rounded-app-lg flex flex-col gap-4 border p-5">
            {addresses.length < MAX_ADDRESSES ? (
              <>
                <p className="text-lv-text-2 m-0">
                  Form answers and sign-ups carry what people typed, so only add
                  an app you trust. Events about sales never name the buyer.
                </p>
                <AddApp workspaceId={workspaceId} choices={CHOICES} />
              </>
            ) : (
              <p className="m-0">
                A page can send to {MAX_ADDRESSES} addresses. Remove one to add
                another.
              </p>
            )}
          </div>
        </section>

        {sends.length ? (
          <section
            aria-labelledby="sends-heading"
            className="flex max-w-180 flex-col gap-3"
          >
            <h2
              id="sends-heading"
              className="text-app-title text-lv-text m-0 font-semibold"
            >
              Lately sent
            </h2>
            <ul
              data-sends
              className="bg-lv-surface border-lv-line rounded-app-lg m-0 flex list-none flex-col border p-0"
            >
              {sends.map((send) => (
                <li
                  key={send.id}
                  data-send={send.state}
                  className="border-lv-line flex flex-col gap-1 border-t p-4 first:border-t-0"
                >
                  <span className="font-semibold">
                    {isEventName(send.event)
                      ? EVENTS[send.event as EventName]
                      : 'A test'}
                  </span>
                  <span className="text-lv-text-2 text-app-small">
                    <LocalTime iso={send.madeAt} />, to{' '}
                    {hosts.get(send.addressId)}
                  </span>
                  <span>{standing(send)}</span>
                  {send.state === 'failed' && isEventName(send.event) ? (
                    <SendAgain
                      workspaceId={workspaceId}
                      id={send.id}
                      host={hosts.get(send.addressId) ?? 'the other app'}
                    />
                  ) : null}
                </li>
              ))}
            </ul>
            <p className="text-lv-text-2 text-app-small m-0">
              The last 20, kept for {KEEP_SENDS_DAYS} days.
            </p>
          </section>
        ) : null}
      </Allowed>
    </main>
  );
}
