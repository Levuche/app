import { ScreenHeader } from '@/components/app-ui/screen-header';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import {
  agentRequests,
  GROUP_TEXT,
  STATUS_TEXT,
  type RequestStatus,
} from '@/lib/agent/requests';
import {
  ListControls,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableEmpty,
  TableHead,
  TableHeader,
  TablePagination,
  TableRow,
} from '@/components/data-table';
import { GuestFirst } from '@/components/guest-first';
import { ScreenLoading } from '@/components/screen-loading';
import { requireUser } from '@/lib/buildbase';
import { agentsOn } from '@/lib/buildbase-config';
import { GUEST_WORDS, isGuest } from '@/lib/guest';
import { guestSaveHref } from '@/lib/guest-save-href';
import { WaitingRequests } from '@/components/waiting-requests';
import { policyDay } from '@/lib/policies';
import { database, listSites } from '@/lib/sites';
import { matchesSearch, pageOf, readTableQuery } from '@/lib/table';
import { waitingRequests } from '@/lib/waiting-requests';
import { AgentSettings } from './agent-settings';
import { ConnectedAgentsButton } from './connected-agents-button';

export const metadata: Metadata = { title: 'AI agents' };
export const dynamic = 'force-dynamic';

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const BASE = '/agents';
/** Requests a page shows (#951); the latest 200 are read. */
const PER_PAGE = 10;

/**
 * The creator's AI agents (docs/AGENTS.md): what agents may do without
 * asking, one choice per group, and what agents asked for and did lately.
 * The agents themselves are listed, and disconnected, in Buildbase's own
 * screen, opened from here. A guest can't connect one (`isGuestGrant`), so
 * they see only that saving their page comes first (#1264).
 */
export default async function AgentsPage(props: Props) {
  if (!agentsOn) notFound();
  await requireUser();
  return (
    <Suspense fallback={<ScreenLoading />}>
      <Agents {...props} />
    </Suspense>
  );
}

async function Agents({ searchParams }: Props) {
  const user = await requireUser();
  if (isGuest(user))
    return (
      <main className="font-app mx-auto flex w-full max-w-180 flex-1 flex-col gap-6 p-4 md:p-6">
        <ScreenHeader title="AI agents">
          <p className="text-lv-text-2 m-0 basis-full md:basis-auto">
            An agent you connect, like Claude or ChatGPT, can build your page’s
            draft whenever you ask.
          </p>
        </ScreenHeader>
        <GuestFirst words={GUEST_WORDS.agents} href={await guestSaveHref()} />
      </main>
    );
  const store = agentRequests(await database());
  const [settings, recent, sites] = await Promise.all([
    store.settings(user.id),
    store.recent(user.id, 200),
    listSites(),
  ]);
  // What waits on them across their pages, including what teammates'
  // agents asked that only an owner or admin may confirm (#786).
  const waiting = (
    await waitingRequests(
      sites.map((site) => ({
        workspaceId: site.workspaceId,
        seat: { isOwner: site.isOwner, canSell: site.canSell },
      }))
    )
  ).filter((item) => item.canConfirm);

  // What agents asked for: searched by what was asked, filtered by where
  // it stands, newest first.
  const query = readTableQuery(await searchParams);
  const statuses = (Object.keys(STATUS_TEXT) as RequestStatus[]).filter(
    (status) => recent.some((request) => request.status === status)
  );
  const state = statuses.includes(query.state as RequestStatus)
    ? query.state
    : '';
  const asked = pageOf(
    recent.filter(
      (request) =>
        (!state || request.status === state) &&
        matchesSearch(query.q, [
          request.summary,
          GROUP_TEXT[request.group].name,
        ])
    ),
    query.page,
    PER_PAGE
  );
  const filters = [
    { key: '', label: 'All', count: recent.length },
    ...statuses.map((status) => ({
      key: status,
      label: STATUS_TEXT[status],
      count: recent.filter((request) => request.status === status).length,
    })),
  ];

  return (
    <main className="font-app mx-auto flex w-full max-w-180 flex-1 flex-col gap-6 p-4 md:p-6">
      <ScreenHeader title="AI agents">
        <div className="flex basis-full flex-col gap-2 md:basis-auto">
          <p className="text-lv-text-2 m-0">
            An agent you connect, like Claude or ChatGPT, can build your page’s
            draft whenever you ask. Choose here what it may do beyond the draft
            without asking you first.
          </p>
          <ConnectedAgentsButton />
        </div>
      </ScreenHeader>

      <WaitingRequests
        id="agents-waiting"
        title="Waiting for you"
        items={waiting}
      />

      <section aria-labelledby="agents-may" className="flex flex-col gap-3">
        <h2 id="agents-may" className="text-app-heading m-0 font-semibold">
          What agents may do
        </h2>
        <p className="text-lv-text-2 m-0">
          With “Ask me each time”, the agent gives you a link to look over what
          it wants to do, and nothing happens until you confirm it here. Your
          choice covers every page you can change, including pages you run with
          other people.
        </p>
        <AgentSettings
          settings={{
            live: settings.live,
            manage: settings.manage,
            delete: settings.delete,
            team: settings.team,
          }}
        />
        <p data-agent-selling-always className="text-lv-text-2 m-0">
          {GROUP_TEXT.selling.name}: an agent always asks first.{' '}
          {GROUP_TEXT.selling.covers}
        </p>
      </section>

      <section aria-labelledby="agents-recent" className="flex flex-col gap-3">
        <h2 id="agents-recent" className="text-app-heading m-0 font-semibold">
          What agents asked for
        </h2>
        {recent.length === 0 ? (
          <p data-agent-requests-empty className="text-lv-text-2 m-0">
            Nothing yet. When an agent asks to do something beyond your draft,
            it shows here.
          </p>
        ) : (
          <>
            <ListControls
              query={{ ...query, state }}
              base={BASE}
              search={{
                label: 'Search what agents asked for',
                placeholder: 'Search requests',
              }}
              filters={{ label: 'Show requests', items: filters }}
            />
            <Table label="What agents asked for" stack data-agent-requests>
              <TableCaption>What agents asked for, newest first</TableCaption>
              <TableHeader>
                <TableRow>
                  <TableHead>Request</TableHead>
                  <TableHead>Kind</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Asked</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {asked.rows.length === 0 ? (
                  <TableEmpty colSpan={4}>
                    Nothing matches. Try another search or filter.
                  </TableEmpty>
                ) : (
                  asked.rows.map((request) => (
                    <TableRow
                      key={request.id}
                      data-status={request.status}
                      data-agent-request
                    >
                      <TableCell label="Request" className="max-w-sm">
                        <Link
                          href={`/agents/requests/${request.id}`}
                          className="text-lv-link font-semibold break-words underline-offset-4 hover:underline"
                        >
                          {request.summary}
                        </Link>
                      </TableCell>
                      <TableCell label="Kind" className="text-app-small">
                        {GROUP_TEXT[request.group].name}
                      </TableCell>
                      <TableCell label="Status" className="text-app-small">
                        {STATUS_TEXT[request.status]}
                      </TableCell>
                      <TableCell
                        label="Asked"
                        className="text-app-small whitespace-nowrap"
                      >
                        {policyDay(request.createdAt)}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
            {asked.pages > 1 || query.q || state ? (
              <TablePagination
                base={BASE}
                query={{ ...query, state }}
                shown={asked}
                noun="requests"
              />
            ) : null}
          </>
        )}
      </section>
    </main>
  );
}
