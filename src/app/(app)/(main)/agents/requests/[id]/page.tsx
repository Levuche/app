import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { AgentChangeList } from '@/components/agent-change-list';
import { PressOnce } from '@/components/press-once';
import { dashboardActor, type Fresh, freshRequest } from '@/lib/agent/confirm';
import { actorSite } from '@/lib/agent/held';
import {
  agentRequests,
  type AgentRequest,
  GROUP_TEXT,
  isRequestId,
  STATUS_TEXT,
} from '@/lib/agent/requests';
import { mayApprove, maySee, waitingWords } from '@/lib/agent/routing';
import { bb, requireUser } from '@/lib/buildbase';
import { agentsOn } from '@/lib/buildbase-config';
import { buttonClasses } from '@/lib/button';
import type { Actor } from '@/lib/ops/access';
import { policyDay } from '@/lib/policies';
import { agentChangeLines } from '@/lib/publish';
import { database, fileBucket } from '@/lib/sites';
import { isPack, PACK_NAMES } from '@/lib/packs';
import { seatOn } from '@/lib/waiting-requests';
import { confirmAgentRequest, declineAgentRequest } from './actions';

export const metadata: Metadata = { title: 'An AI agent asks' };
export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ done?: string | string[] }>;
}

const link = 'text-lv-link font-semibold underline-offset-4 hover:underline';

/** What the request did, from its outcome, in the creator's words. */
function outcomeWords(request: AgentRequest) {
  const outcome = request.outcome ?? {};
  if (request.status === 'failed')
    return typeof outcome.message === 'string'
      ? outcome.message
      : 'It didn’t work.';
  if (request.status === 'running')
    return 'It started and hasn’t finished yet. Refresh this page in a moment to see what came of it.';
  if (request.status === 'cancelled')
    return 'The agent was disconnected, so nothing happened.';
  if (request.status !== 'done') return null;
  const at = typeof outcome.address === 'string' ? outcome.address : null;
  if (request.tool === 'publish_policy' && typeof outcome.version === 'number')
    return outcome.on_live_page === true
      ? `Version ${outcome.version} of the policy is on your live page.`
      : `Version ${outcome.version} of the policy is published. Visitors see it with your next publish.`;
  if (request.tool === 'set_policy_on_live_page')
    return outcome.on_live_page === true
      ? 'The policy is on your live page.'
      : 'The policy is off your live page.';
  if (at && typeof outcome.sends_to === 'string')
    return `${at} sends visitors to ${outcome.sends_to}.`;
  if (typeof outcome.live_version === 'number')
    return `Version ${outcome.live_version} is live${at ? ` at ${at}` : ''}.`;
  if (outcome.deleted === true)
    return `It can be brought back for ${outcome.restore_days ?? 30} days.`;
  if (outcome.restored === true) return `It’s back${at ? ` at ${at}` : ''}.`;
  if (typeof outcome.preview_on === 'boolean')
    return outcome.preview_on
      ? 'The private preview link is on. Find it on the Publish screen.'
      : 'The private preview link is off.';
  if (request.tool === 'create_site' && at) return `Your new page is at ${at}.`;
  if (request.tool === 'change_address' && at)
    return `Your page is now at ${at}.`;
  if (outcome.checkout_started === true)
    return isPack(outcome.pack)
      ? `The checkout opened. Once you pay, the ${PACK_NAMES[outcome.pack]} is yours for this page.`
      : 'The checkout opened. Once you pay, the page can go live.';
  if (typeof outcome.invited === 'string')
    return `We emailed ${outcome.invited} an invitation.`;
  if (typeof outcome.removed === 'string')
    return 'They’re no longer on the team.';
  if (typeof outcome.withdrawn === 'string')
    return 'The invitation’s link no longer works.';
  if (request.tool === 'change_team_role' && typeof outcome.role === 'string')
    return `They’re now ${outcome.role}.`;
  if (outcome.asked === true)
    return 'The Levuche team will look at your page again.';
  return 'Done.';
}

/** The name of the teammate whose agent asked, for the people it waits on. */
async function requesterName(request: AgentRequest) {
  if (!request.workspaceId) return null;
  try {
    const workspace = await bb.workspace.get(request.workspaceId);
    const member = (workspace.users ?? []).find(
      (one) => ((one as { id?: string }).id ?? one._id) === request.userId
    );
    return member?.name || null;
  } catch {
    return null;
  }
}

/** For a publish, what agents changed since the live version. */
async function publishLines(actor: Actor, request: AgentRequest) {
  if (request.tool !== 'publish_draft' || !request.workspaceId) return null;
  try {
    const db = await database();
    const { site, store } = await actorSite(actor, db, request.workspaceId);
    const [draft, changes] = await Promise.all([
      store.draft(site.id),
      store.agentChanges(site.id, site.livePublishedAt),
    ]);
    return draft ? agentChangeLines(changes, draft) : null;
  } catch {
    return null;
  }
}

/**
 * One thing an AI agent asked to do beyond the draft (docs/AGENTS.md, "Ask
 * or Allow"), for whoever it waits on to look over and confirm or decline:
 * the creator whose agent asked, or, for a step only the page's owner or an
 * owner or admin may take (#786), that person. Opening it never does
 * anything. Only the creator whose agent asked and the people it waits on
 * can see it; the creator sees who it waits on, without Confirm.
 */
export default async function AgentRequestPage({
  params,
  searchParams,
}: Props) {
  if (!agentsOn) notFound();
  const { id } = await params;
  if (!isRequestId(id)) notFound();
  const user = await requireUser();
  const db = await database();
  const request = await agentRequests(db).find(id);
  if (!request) notFound();
  const mine = request.userId === user.id;
  const viewer = {
    userId: user.id,
    seat:
      mine && request.waitingOn === 'you'
        ? null
        : await seatOn(request.workspaceId),
  };
  if (!maySee(request, viewer)) notFound();
  const { done } = await searchParams;
  const said = Array.isArray(done) ? done[0] : done;

  const waiting = request.status === 'pending';
  const canConfirm = waiting && mayApprove(request, viewer);
  const waitsWords = waitingWords(request, viewer);
  const asker = mine ? null : await requesterName(request);
  const agent = request.agentName ? `${request.agentName}, an AI agent` : null;
  const actor = dashboardActor(
    user,
    bb.workspace,
    {
      users: bb.users,
      invitations: bb.invitations,
    },
    bb.addOns
  );
  let fresh: Fresh | null = null;
  let lines: Awaited<ReturnType<typeof publishLines>> = null;
  // Prepared again only for the person who may confirm it, as them: that's
  // who it would run as.
  if (canConfirm) {
    const env = { db, files: await fileBucket().catch(() => undefined) };
    [fresh, lines] = await Promise.all([
      freshRequest(request, actor, env),
      publishLines(actor, request),
    ]);
  }
  const result = outcomeWords(request);

  return (
    <main className="font-app max-w-form mx-auto flex w-full flex-1 flex-col gap-6 p-4 md:p-6">
      <div className="flex flex-col gap-2">
        <h1 className="font-app-display text-app-display text-lv-text m-0 font-semibold">
          {waiting ? 'An AI agent asks' : 'What an AI agent asked'}
        </h1>
        <p className="text-lv-text-2 m-0">
          {mine
            ? `${agent ?? 'An AI agent'} you connected asked for this on ${policyDay(request.createdAt)}. `
            : `${agent ?? 'An AI agent'} that ${asker ?? 'someone on this page’s team'} connected asked for this on ${policyDay(request.createdAt)}. `}
          {mine && request.waitingOn === 'you'
            ? 'Only you can see it.'
            : mine
              ? 'Only you and the people who may decide can see it.'
              : 'Only they and the people who may decide can see it.'}
        </p>
      </div>

      <p role="status" className="m-0 font-semibold empty:hidden">
        {said === 'changed'
          ? 'Something changed while you were looking. Look it over again before you confirm.'
          : said === 'cant'
            ? 'This can’t happen now, so nothing changed.'
            : said === 'error' && waiting
              ? 'Levuche couldn’t confirm this just now, so nothing happened and it’s still waiting for you. Try Confirm again in a moment.'
              : said === 'not-yours' && waiting
                ? `${waitsWords} to decide, so nothing happened.`
                : ''}
      </p>

      <section
        aria-labelledby="request-what"
        data-agent-request={request.status}
        className="bg-lv-surface border-lv-line rounded-app-lg p-card flex flex-col gap-3 border"
      >
        <h2 id="request-what" className="text-app-heading m-0 font-semibold">
          {GROUP_TEXT[request.group].name}
        </h2>
        <p data-request-summary className="m-0 break-words">
          {waiting && fresh?.ok ? fresh.prepared.summary : request.summary}
        </p>
        {waiting ? (
          <p
            data-request-waiting={request.waitingOn}
            className="m-0 font-semibold"
          >
            {waitsWords}
          </p>
        ) : null}
        {!waiting ? (
          <p data-request-status className="m-0">
            <span className="font-semibold">
              {STATUS_TEXT[request.status]}.
            </span>{' '}
            {result}
          </p>
        ) : null}
      </section>

      {waiting && fresh && !fresh.ok ? (
        <p data-request-problem className="m-0">
          This can’t happen now: {fresh.message}
        </p>
      ) : null}

      {waiting && fresh?.ok && fresh.changed.length ? (
        <div
          data-request-changed
          className="border-lv-line rounded-app-lg p-card flex flex-col gap-2 border"
        >
          <p className="m-0 font-semibold">Changed since the agent asked</p>
          <ul className="m-0 flex flex-col gap-1 pl-5">
            {fresh.changed.map((change) => (
              <li key={change}>{change}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {waiting && fresh?.ok && request.workspaceId && lines ? (
        <section
          aria-labelledby="request-changes"
          className="flex flex-col gap-3"
        >
          <h2
            id="request-changes"
            className="text-app-heading m-0 font-semibold"
          >
            What goes live
          </h2>
          {lines.length ? (
            <AgentChangeList workspaceId={request.workspaceId} lines={lines} />
          ) : null}
          <p className="m-0">
            <Link
              href={`/sites/${request.workspaceId}/publish`}
              className={link}
            >
              Look over the whole draft on the Publish screen
            </Link>
          </p>
        </section>
      ) : null}

      {waiting ? (
        <form className="flex flex-wrap gap-3">
          <input type="hidden" name="id" value={request.id} />
          {canConfirm && fresh?.ok ? (
            <>
              <input type="hidden" name="seen" value={fresh.seen} />
              <PressOnce
                formAction={confirmAgentRequest}
                className={buttonClasses('primary')}
                busy="Confirming…"
              >
                {request.tool === 'buy_site' ||
                request.tool === 'buy_section_pack'
                  ? 'Confirm and go to checkout'
                  : 'Confirm'}
              </PressOnce>
            </>
          ) : null}
          <PressOnce
            formAction={declineAgentRequest}
            className={buttonClasses(
              canConfirm && fresh?.ok ? 'outline' : 'primary'
            )}
            busy={canConfirm ? 'Declining…' : 'Withdrawing…'}
          >
            {canConfirm ? 'Decline' : 'Withdraw the request'}
          </PressOnce>
        </form>
      ) : null}

      <p className="m-0">
        <Link href="/agents" className={link}>
          Your AI agents
        </Link>
      </p>
    </main>
  );
}
