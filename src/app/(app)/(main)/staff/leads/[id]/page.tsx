import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cn } from '@levuche/kit';
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/data-table';
import { TablePagination } from '@/components/data-table';
import { LocalTime } from '@/components/local-time';
import { PressOnce } from '@/components/press-once';
import { pageOf, readTableQuery } from '@/lib/table';
import { buttonClasses } from '@/lib/button';
import { leadPage, leadTest, syncLeadShowcases } from '@/lib/lead-pages';
import { getLead, type LeadEvent } from '@/lib/lead-store';
import {
  allowedMoves,
  isLeadStatus,
  PLATFORM_NAMES,
  shortCount,
  STATUS_NAMES,
} from '@/lib/leads';
import { showcaseName } from '@/lib/showcase';
import { database } from '@/lib/sites';
import { isStaffAdmin } from '@/lib/staff';
import { requireStaff } from '@/lib/staff-session';
import { removeLeadAccount } from '../actions';
import {
  AddAccountForm,
  EditAccountForm,
  EditLeadForm,
  StatusForm,
} from '../lead-forms';
import { StatusPill } from '../status-pill';
import { PagePanel } from './page-panel';

export const metadata: Metadata = { title: 'Lead' };

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const card =
  'bg-lv-surface border-lv-line rounded-app-lg p-card flex flex-col gap-4 border';
const link = 'text-lv-link font-semibold underline-offset-4 hover:underline';

const DONE: Record<string, string> = {
  created: 'Lead saved.',
  'created-dnc-name':
    'Lead saved. Another lead with the same name is marked Do not contact: if it’s the same person, mark this one too and contact neither.',
  edited: 'Changes saved.',
  unchanged: 'Nothing changed.',
  status: 'Status changed.',
  'account-added': 'Account added.',
  'account-changed': 'Account saved.',
  'account-removed': 'Account removed.',
  'last-account': 'A lead keeps at least one account.',
  locked: 'This lead is marked Do not contact and can’t be changed.',
  limited: 'Too many changes this minute. Wait a minute and try again.',
  'not-found': 'That account is gone. Reload the page.',
  'no-site': 'No Levuche page at that address.',
  'not-member':
    'You can’t edit that page, so you can’t link it or make it a showcase. Ask someone on that page’s team.',
  'page-linked': 'Page linked.',
  'page-unlinked': 'Page unlinked. The page itself is as it was.',
  'has-site': 'This lead has a page already. Unlink it first.',
  taken: 'That page is linked to another lead. A page is for one lead only.',
  'no-page':
    'The page is missing, paused or deleted, so nothing was made for it.',
  'no-account':
    'Give the account the showcase is for, as a profile link or @name.',
  'other-lead':
    'That account belongs to another lead, so the showcase wasn’t made for it.',
  'showcase-made': 'Showcase made.',
  published:
    'That page has been published, so it is public already and can’t be a showcase.',
  'removed-before':
    'That account asked for a page made for it to come down, so it can’t be a showcase again.',
  tested: 'Check recorded.',
  invalid: 'Keep the note under 2000 characters.',
  'link-made': 'Share link made.',
  'link-kept': 'A share link still works, so it was kept.',
  'no-showcase':
    'No link made: the page isn’t a showcase now, or it has ended or is paused.',
  'too-many-links': 'Too many share links made lately. Wait a few minutes.',
};

const FIELD_NAMES: Record<string, string> = {
  displayName: 'Name',
  niche: 'Niche',
  language: 'Language',
  country: 'Country',
  priority: 'Priority',
  notes: 'Notes',
};

const value = (text: string | null) => {
  if (!text) return '–';
  const [platform, ...rest] = text.split(':');
  return platform in PLATFORM_NAMES && rest.length
    ? `${PLATFORM_NAMES[platform as keyof typeof PLATFORM_NAMES]} ${rest.join(':')}`
    : isLeadStatus(text)
      ? STATUS_NAMES[text]
      : text;
};

/** One history row in words. */
function what(event: LeadEvent): string {
  switch (event.type) {
    case 'created':
      return `Saved, with ${value(event.toValue)}`;
    case 'edited':
      return `${FIELD_NAMES[event.note ?? ''] ?? 'A detail'} changed from “${event.fromValue ?? '–'}” to “${event.toValue ?? '–'}”`;
    case 'status':
      return `${value(event.fromValue)} → ${value(event.toValue)}${event.note ? `: ${event.note}` : ''}`;
    case 'account_added':
      return `Added ${value(event.toValue)}`;
    case 'account_changed':
      return `Changed ${value(event.fromValue)}${event.note ? `: ${event.note}` : ''}`;
    case 'account_removed':
      return `Removed ${value(event.fromValue)}`;
    case 'seen_again':
      return 'Found again by a research batch';
    case 'site_linked':
      return `Page linked: ${event.toValue ?? 'a page'}`;
    case 'site_unlinked':
      return 'Page unlinked';
    case 'showcase_made':
      return `Showcase made for ${event.toValue ?? 'an account'}`;
    case 'showcase_tested':
      return `Showcase checked${event.note ? `: ${event.note}` : ''}`;
    case 'share_link_made':
      return `Share link made${event.note ? `: ${event.note}` : ''}`;
  }
}

/**
 * One lead (plan section 6, the lead detail): its accounts with followers
 * and where each figure came from, its status with only the moves allowed,
 * its details and every change. A lead marked Do not contact opens
 * read-only, with its reason, until an admin lifts it (B9, B10).
 */
export default async function LeadPage({ params, searchParams }: Props) {
  const user = await requireStaff();
  const { id } = await params;
  const asked = await searchParams;
  const done = asked.done;
  const query = readTableQuery(asked);
  const db = await database();
  // Claimed and expired come from the showcase itself (plan B7, B8).
  await syncLeadShowcases(db);
  const detail = await getLead(db, id);
  if (!detail) notFound();
  const { lead, accounts, events } = detail;
  // The last 100 changes, 15 at a time (#951).
  const history = pageOf(events, Number(query.rest?.hpage) || 1, 15);
  const tested = await leadTest(db, id);
  const page = tested ? await leadPage(db, tested, { withLink: true }) : null;
  const primary = accounts[0]
    ? showcaseName({
        platform: accounts[0].platform,
        handle: accounts[0].handle,
      })
    : null;
  const locked = lead.status === 'do_not_contact';
  const actor = {
    userId: user.id,
    via: 'person' as const,
    admin: isStaffAdmin(user),
  };

  return (
    <main className="font-app max-w-app-content mx-auto flex w-full flex-1 flex-col gap-6 p-4 md:p-6">
      <div className="flex flex-col gap-2">
        <Link href="/staff/leads" className={link}>
          ← Leads
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="font-app-display text-app-display text-lv-text m-0 font-semibold break-words">
            {lead.displayName}
          </h1>
          <StatusPill status={lead.status} />
        </div>
        <p className="text-lv-text-2 m-0">
          {[lead.niche, lead.language, lead.country]
            .filter(Boolean)
            .join(' · ') || 'No niche or language yet'}{' '}
          · {lead.priority[0].toUpperCase() + lead.priority.slice(1)} priority
        </p>
      </div>
      <p role="status" className="m-0 font-semibold empty:hidden">
        {typeof done === 'string' ? (DONE[done] ?? null) : null}
      </p>
      {locked ? (
        <div
          role="note"
          className="border-lv-danger-soft bg-lv-danger-soft text-lv-on-danger-soft rounded-md border p-3 font-semibold"
          data-lead-locked
        >
          Do not contact: {lead.statusReason}. This lead is read-only, and no
          page, showcase or message is made for them.
        </div>
      ) : lead.statusReason ? (
        <p className="m-0">
          <span className="text-lv-text-2">
            Why {STATUS_NAMES[lead.status]}:{' '}
          </span>
          {lead.statusReason}
          {lead.lookAgainOn ? (
            <span className="text-lv-text-2">
              {' '}
              · Look again on {lead.lookAgainOn}
            </span>
          ) : null}
        </p>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-6">
          <section aria-labelledby="accounts" className={card}>
            <h2 id="accounts" className="text-app-heading m-0 font-semibold">
              Accounts ({accounts.length})
            </h2>
            <Table label="Accounts" data-lead-accounts>
              <TableCaption>
                Accounts, the one to message first on top
              </TableCaption>
              <TableHeader>
                <tr>
                  <TableHead>Account</TableHead>
                  <TableHead>Followers</TableHead>
                  <TableHead>Can message</TableHead>
                </tr>
              </TableHeader>
              <TableBody>
                {accounts.map((account) => (
                  <TableRow
                    key={account.id}
                    data-account={`${account.platform}:${account.handle}`}
                  >
                    <TableCell className="min-w-52">
                      <span className="text-app-small text-lv-text-2 block font-semibold">
                        {PLATFORM_NAMES[account.platform]}
                        {account.isPrimary ? ' · message first' : ''}
                        {account.hasLinkPage ? ' · has a link page' : ''}
                      </span>
                      <a
                        href={account.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={cn(link, 'break-all')}
                      >
                        {account.handle}
                      </a>
                      {locked ? null : (
                        <details className="mt-1">
                          <summary className="text-lv-link text-app-small cursor-pointer font-semibold">
                            Edit
                          </summary>
                          <EditAccountForm id={lead.id} account={account} />
                          {accounts.length > 1 ? (
                            <form action={removeLeadAccount} className="pt-3">
                              <input type="hidden" name="id" value={lead.id} />
                              <input
                                type="hidden"
                                name="accountId"
                                value={account.id}
                              />
                              <PressOnce
                                busy="Removing…"
                                className={buttonClasses('danger')}
                              >
                                Remove this account
                              </PressOnce>
                            </form>
                          ) : null}
                        </details>
                      )}
                    </TableCell>
                    <TableCell className="tabular-nums">
                      {shortCount(account.followers)}
                      {account.source ? (
                        <span className="text-lv-text-2 text-app-small block">
                          {account.source}
                          {account.followersCheckedAt ? (
                            <>
                              , <LocalTime iso={account.followersCheckedAt} />
                            </>
                          ) : null}
                        </span>
                      ) : null}
                    </TableCell>
                    <TableCell>
                      {account.canMessage === 'yes'
                        ? 'Yes'
                        : account.canMessage === 'no'
                          ? 'No'
                          : 'Not checked'}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            {locked ? null : (
              <details>
                <summary
                  className={cn(
                    buttonClasses('outline'),
                    'list-none [&::-webkit-details-marker]:hidden'
                  )}
                >
                  Add an account
                </summary>
                <div className="pt-3">
                  <AddAccountForm id={lead.id} />
                </div>
              </details>
            )}
          </section>

          <PagePanel
            id={lead.id}
            page={page}
            locked={locked}
            primary={primary}
          />

          {locked ? null : (
            <section aria-labelledby="details" className={card}>
              <h2 id="details" className="text-app-heading m-0 font-semibold">
                Details
              </h2>
              <EditLeadForm lead={lead} />
            </section>
          )}
          {locked && lead.notes ? (
            <section aria-labelledby="notes" className={card}>
              <h2 id="notes" className="text-app-heading m-0 font-semibold">
                Notes
              </h2>
              <p className="m-0 whitespace-pre-wrap">{lead.notes}</p>
            </section>
          ) : null}
        </div>

        <div className="flex min-w-0 flex-col gap-6">
          <section aria-labelledby="status" className={card}>
            <h2 id="status" className="text-app-heading m-0 font-semibold">
              Status
            </h2>
            <StatusForm
              id={lead.id}
              current={lead.status}
              allowed={allowedMoves(lead.status, actor)}
            />
            <p className="text-lv-text-2 text-app-small m-0">
              Last contacted:{' '}
              {lead.lastContactedAt ? (
                <LocalTime iso={lead.lastContactedAt} />
              ) : (
                'never'
              )}
            </p>
          </section>

          <section aria-labelledby="history" className={card} data-lead-history>
            <h2 id="history" className="text-app-heading m-0 font-semibold">
              History
            </h2>
            <ol className="m-0 flex list-none flex-col gap-3 p-0">
              {history.rows.map((event) => (
                <li
                  key={event.id}
                  className="border-lv-line flex flex-col gap-0.5 border-t pt-3 first:border-t-0 first:pt-0"
                  data-event={event.type}
                >
                  <span className="break-words">{what(event)}</span>
                  <span className="text-lv-text-2 text-app-small">
                    <LocalTime iso={event.at} /> ·{' '}
                    {event.via === 'system'
                      ? 'Levuche, from the showcase'
                      : `${event.via === 'agent' ? 'An agent for ' : ''}${
                          event.userId === user.id
                            ? 'you'
                            : `team member ${event.userId}`
                        }`}
                  </span>
                </li>
              ))}
            </ol>
            {history.pages > 1 ? (
              <TablePagination
                query={query}
                href={({ page: at = 1 }) =>
                  `/staff/leads/${id}${at > 1 ? `?hpage=${at}` : ''}#history`
                }
                shown={history}
                noun="changes"
              />
            ) : null}
          </section>
        </div>
      </div>
    </main>
  );
}
