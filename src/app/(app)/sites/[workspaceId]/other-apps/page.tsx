import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { LocalTime } from '@/components/local-time';
import { Allowed } from '@/components/role-notice';
import {
  type EventAddress,
  type EventSend,
  EVENTS,
  eventAddresses,
  type EventName,
  eventSendsOn,
  isEventName,
  KEEP_SENDS_DAYS,
  MAX_ADDRESSES,
} from '@/lib/event-sends';
import { answerWords, hostOf } from '@/lib/event-checks';
import { database, getSite } from '@/lib/sites';
import { Apps, type EventChoice, SendAgain } from './app-forms';

type Props = { params: Promise<{ workspaceId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { site } = await getSite((await params).workspaceId);
  return { title: `Other apps for ${site.name}` };
}

const CHOICES: EventChoice[] = Object.entries(EVENTS).map(([name, words]) => ({
  name,
  words,
}));

/** How one send stands, in words. */
function standing({ state, answer }: EventSend, to?: EventAddress) {
  if (state === 'sent') return 'Sent';
  if (state === 'gone') return 'Not sent, because what it was about is deleted';
  if (state === 'waiting' && answer === null) return 'On its way';
  const why = to
    ? answerWords(answer ?? 0, { ...to, host: hostOf(to.url) }).short
    : 'it didn’t go through';
  return state === 'failed' ? `Not sent: ${why}` : `Trying again: ${why}`;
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
  const byId = new Map(addresses.map((one) => [one.id, one]));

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
          such as Zapier, Make, n8n or one of your own.
          {/* words-ok: webhook. It’s what Zapier and Make call it on their own screens. */}{' '}
          In that app, choose to start with a webhook. It gives you an address
          to paste here.
        </p>
      </div>
      <Allowed access={access} action="sendEvents">
        <Apps
          workspaceId={workspaceId}
          apps={addresses}
          choices={CHOICES}
          most={MAX_ADDRESSES}
        />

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
              {sends.map((send) => {
                const to = byId.get(send.addressId);
                const host = to ? hostOf(to.url) : 'the other app';
                return (
                  <li
                    key={send.id}
                    data-send={send.state}
                    className="border-lv-line flex flex-col gap-1 border-t p-4 first:border-t-0"
                  >
                    <span
                      id={`send-${send.id}`}
                      tabIndex={-1}
                      className="font-semibold outline-none"
                    >
                      {isEventName(send.event)
                        ? EVENTS[send.event as EventName]
                        : 'A test'}
                    </span>
                    <span className="text-lv-text-2 text-app-small">
                      <LocalTime iso={send.madeAt} />, to {host}
                    </span>
                    <span>{standing(send, to)}</span>
                    {isEventName(send.event) ? (
                      <SendAgain
                        workspaceId={workspaceId}
                        id={send.id}
                        host={host}
                        show={send.state === 'failed'}
                        about={`send-${send.id}`}
                      />
                    ) : null}
                  </li>
                );
              })}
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
