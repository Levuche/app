import type { Metadata } from 'next';
import Link from 'next/link';
import { cn } from '@levuche/kit';
import { syncLeadShowcases } from '@/lib/lead-pages';
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableEmpty,
  TableFilters,
  TableHead,
  TableHeader,
  TablePagination,
  TableRow,
  RowActions,
  TableSearch,
  TableSearchForm,
  TableSearchInput,
  type TableFilter,
} from '@/components/data-table';
import { LocalTime } from '@/components/local-time';
import { buttonClasses } from '@/lib/button';
import {
  LEAD_VIEWS,
  listBatches,
  type LeadFilter,
  listLeads,
  statusCounts,
  type LeadView,
} from '@/lib/lead-store';
import {
  isLeadPlatform,
  isLeadStatus,
  LEAD_PLATFORMS,
  LEAD_STATUSES,
  PLATFORM_NAMES,
  shortCount,
  STATUS_NAMES,
} from '@/lib/leads';
import {
  matchesSearch,
  pageOf,
  readTableQuery,
  type TableQuery,
} from '@/lib/table';
import { database } from '@/lib/sites';
import { requireStaff } from '@/lib/staff-session';
import { NewBatchForm } from './lead-forms';
import { StatusPill } from './status-pill';

export const metadata: Metadata = { title: 'Leads' };

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const BASE = '/staff/leads';
const PER_PAGE = 25;
/** Research batches a page shows (#951); 200 are read, newest first. */
const BATCHES_PER_PAGE = 10;

const link = 'text-lv-link font-semibold underline-offset-4 hover:underline';
const card =
  'bg-lv-surface border-lv-line rounded-app-lg p-card flex flex-col gap-4 border';
const field =
  'border-lv-line-strong bg-lv-surface text-lv-text rounded-app-md min-h-app-control border px-3 font-[inherit]';

/** The funnel on top: the steps the team counts (plan section 6). */
const FUNNEL = [
  'researched',
  'qualified',
  'showcase_ready',
  'messaged',
  'replied',
  'claimed',
] as const;

const CREATED = [
  { days: '', label: 'Any time' },
  { days: '1', label: 'Last day' },
  { days: '7', label: 'Last 7 days' },
  { days: '30', label: 'Last 30 days' },
];

const SORTS = [
  { key: '', label: 'Newest' },
  { key: 'updated', label: 'Changed lately' },
  { key: 'followers', label: 'Most followers' },
  { key: 'name', label: 'Name' },
];

const all = (value: string | string[] | undefined) =>
  (Array.isArray(value) ? value : value ? [value] : []).flatMap((one) =>
    one.split(',')
  );

/**
 * The Levuche team's lead dashboard (owner's plan, 10 Dec 2026, phase 1):
 * every creator the team researches, with their accounts and where the
 * work stands, so nobody is researched or messaged twice. Search, filters
 * and pages are in the address and read in SQL. "Not found" for anyone who
 * isn't on the team.
 */
export default async function LeadsPage({ searchParams }: Props) {
  await requireStaff();
  const params = await searchParams;
  const query = readTableQuery(params);
  const statuses = [...new Set(all(params.status).filter(isLeadStatus))];
  const platform = query.rest?.platform;
  const created = Number(query.rest?.created) || null;
  const view = query.state in LEAD_VIEWS ? (query.state as LeadView) : null;
  const sort = query.rest?.sort;
  // Every link keeps the statuses ticked, as one parameter.
  query.rest = { ...query.rest, status: statuses.join(',') };
  const db = await database();
  // Claimed and expired come from the showcase itself (plan B7, B8).
  await syncLeadShowcases(db);
  const filter: LeadFilter = {
    q: query.q,
    statuses,
    platform: isLeadPlatform(platform) ? platform : null,
    niche: query.rest.niche ?? null,
    language: query.rest.language ?? null,
    createdDays: created,
    researchBatchId: query.rest.batch ?? null,
    sort:
      sort === 'updated' || sort === 'followers' || sort === 'name'
        ? sort
        : 'created',
  };
  const [shown, counts, viewCounts, batches] = await Promise.all([
    listLeads(db, { ...filter, view }, query.page, PER_PAGE),
    statusCounts(db, created),
    Promise.all(
      (Object.keys(LEAD_VIEWS) as LeadView[]).map(
        async (key) =>
          (await listLeads(db, { ...filter, view: key }, 1, 1)).total
      )
    ),
    listBatches(db, 200),
  ]);
  const everyLead = Object.values(counts).reduce((sum, n) => sum + n, 0);
  const filters: TableFilter[] = [
    { key: '', label: 'All', count: (await listLeads(db, filter, 1, 1)).total },
    ...(Object.keys(LEAD_VIEWS) as LeadView[]).map((key, i) => ({
      key,
      label: LEAD_VIEWS[key],
      count: viewCounts[i],
    })),
  ];
  const batch = batches.find((one) => one.id === query.rest?.batch);
  // The batches list has its own search (bq) and page (bpage), so it pages
  // without moving the leads above it.
  const batchQ = (query.rest.bq ?? '').trim().slice(0, 100);
  const batchPage = pageOf(
    batches.filter((one) => matchesSearch(batchQ, [one.brief])),
    Number(query.rest.bpage) || 1,
    BATCHES_PER_PAGE
  );
  const batchKeep = Object.fromEntries(
    Object.entries({
      ...query.rest,
      q: query.q,
      state: query.state,
      page: query.page > 1 ? String(query.page) : '',
    }).filter(([key, value]) => value && key !== 'bq' && key !== 'bpage')
  );
  const batchHref = (changes: Partial<TableQuery>) => {
    const params = new URLSearchParams(batchKeep);
    if (batchQ) params.set('bq', batchQ);
    if ((changes.page ?? 1) > 1) params.set('bpage', String(changes.page));
    return `${BASE}?${params.toString()}#research-batches`;
  };
  const filtered =
    statuses.length > 0 ||
    Boolean(
      platform || created || query.rest.niche || query.rest.language || batch
    );

  return (
    <main className="font-app max-w-app-content mx-auto flex w-full flex-1 flex-col gap-6 p-4 md:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="font-app-display text-app-display text-lv-text m-0 font-semibold">
          Leads
        </h1>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Link href="/staff/showcases" className={link}>
            Showcases
          </Link>
          <Link
            href="/staff/leads/new"
            className={buttonClasses('primary')}
            data-add-lead
          >
            Add lead
          </Link>
        </div>
      </div>

      <section aria-labelledby="funnel" data-lead-funnel>
        <h2 id="funnel" className="sr-only">
          Leads by status
          {created ? `, created in the last ${created} days` : ''}
        </h2>
        <ul className="m-0 grid list-none grid-cols-2 gap-2 p-0 sm:grid-cols-3 lg:grid-cols-6">
          {FUNNEL.map((status) => (
            <li key={status}>
              <Link
                href={`${BASE}?status=${status}`}
                className="bg-lv-surface border-lv-line rounded-app-md hover:border-lv-link flex flex-col gap-0.5 border px-3 py-2 no-underline"
                data-funnel={status}
              >
                <span className="text-lv-text-2 text-app-small font-semibold">
                  {STATUS_NAMES[status]}
                </span>
                <span className="text-app-heading text-lv-text font-semibold tabular-nums">
                  {counts[status]}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="list" className="flex flex-col gap-4">
        <h2 id="list" className="text-app-heading m-0 font-semibold">
          {batch ? 'Leads from one research batch' : `All leads (${everyLead})`}
        </h2>
        {batch ? (
          <p className="m-0" data-batch-shown>
            <span className="text-lv-text-2">Brief: </span>
            {batch.brief} ·{' '}
            <Link href={BASE} className={link}>
              Show all leads
            </Link>
          </p>
        ) : null}
        <TableSearch
          query={query}
          label="Search by name, niche or handle"
          placeholder="@handle or name"
        />
        <form
          method="get"
          className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5 lg:items-end"
          data-lead-filters
        >
          {query.q ? <input type="hidden" name="q" value={query.q} /> : null}
          {query.state ? (
            <input type="hidden" name="state" value={query.state} />
          ) : null}
          {query.rest.batch ? (
            <input type="hidden" name="batch" value={query.rest.batch} />
          ) : null}
          <fieldset className="border-lv-line rounded-app-md m-0 border px-3 py-2 sm:col-span-2 lg:col-span-5">
            <legend className="text-app-small px-1 font-semibold">
              Status
            </legend>
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              {LEAD_STATUSES.map((status) => (
                <label
                  key={status}
                  className="inline-flex min-h-6 items-center gap-2"
                >
                  <input
                    type="checkbox"
                    name="status"
                    value={status}
                    defaultChecked={statuses.includes(status)}
                  />
                  {STATUS_NAMES[status]}
                </label>
              ))}
            </div>
          </fieldset>
          <label className="flex flex-col gap-1">
            <span className="text-app-small font-semibold">Platform</span>
            <select
              name="platform"
              defaultValue={platform ?? ''}
              className={field}
            >
              <option value="">Any</option>
              {LEAD_PLATFORMS.map((one) => (
                <option key={one} value={one}>
                  {PLATFORM_NAMES[one]}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-app-small font-semibold">Niche</span>
            <input
              name="niche"
              defaultValue={query.rest.niche ?? ''}
              className={field}
              autoComplete="off"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-app-small font-semibold">Language</span>
            <input
              name="language"
              defaultValue={query.rest.language ?? ''}
              className={field}
              autoComplete="off"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-app-small font-semibold">Created</span>
            <select
              name="created"
              defaultValue={created ? String(created) : ''}
              className={field}
            >
              {CREATED.map((one) => (
                <option key={one.days} value={one.days}>
                  {one.label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-app-small font-semibold">Order</span>
            <select name="sort" defaultValue={sort ?? ''} className={field}>
              {SORTS.map((one) => (
                <option key={one.key} value={one.key}>
                  {one.label}
                </option>
              ))}
            </select>
          </label>
          <div className="flex flex-wrap items-center gap-3 sm:col-span-2 lg:col-span-5">
            <button type="submit" className={buttonClasses('outline')}>
              Show leads
            </button>
            {filtered ? (
              <Link href={BASE} className={link}>
                Clear filters
              </Link>
            ) : null}
          </div>
        </form>
        <TableFilters
          base={BASE}
          query={query}
          filters={filters}
          label="Show"
        />
        <Table label="Leads" data-lead-table>
          <TableCaption>
            Leads{view ? `: ${LEAD_VIEWS[view]}` : ''}
          </TableCaption>
          <TableHeader>
            <tr>
              <TableHead>Creator</TableHead>
              <TableHead>Accounts</TableHead>
              <TableHead>Followers</TableHead>
              <TableHead>Niche</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Contacted</TableHead>
              <TableHead>Created</TableHead>
            </tr>
          </TableHeader>
          <TableBody>
            {shown.rows.length === 0 ? (
              <TableEmpty colSpan={7}>
                {everyLead === 0 ? (
                  <span className="flex flex-col items-start gap-3">
                    <span>
                      No leads yet. A lead is one creator the team is looking
                      at, with all their social accounts, from research to the
                      claim. Saving everyone here means nobody is researched or
                      messaged twice.
                    </span>
                    <Link
                      href="/staff/leads/new"
                      className={buttonClasses('primary')}
                    >
                      Add lead
                    </Link>
                  </span>
                ) : (
                  'Nothing matches. Try another search or filter.'
                )}
              </TableEmpty>
            ) : (
              shown.rows.map((row) => (
                <TableRow key={row.id} data-lead={row.id}>
                  <TableCell className="min-w-44">
                    <Link
                      href={`${BASE}/${row.id}`}
                      className={cn(
                        link,
                        'inline-flex min-h-6 items-center break-words'
                      )}
                    >
                      {row.displayName}
                    </Link>
                    {row.primary ? (
                      <>
                        <br />
                        <a
                          href={row.primary.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-lv-text-2 text-app-small inline-flex min-h-6 items-center break-all underline-offset-4 hover:underline"
                        >
                          {PLATFORM_NAMES[row.primary.platform]}:{' '}
                          {row.primary.platform === 'website' ||
                          row.primary.platform === 'email'
                            ? row.primary.handle
                            : `@${row.primary.handle.replace(/^(in|company|c|user)\//, '')}`}
                        </a>
                      </>
                    ) : null}
                  </TableCell>
                  <TableCell className="text-app-small">
                    {row.platforms.map((one) => PLATFORM_NAMES[one]).join(', ')}
                  </TableCell>
                  <TableCell className="tabular-nums">
                    {shortCount(row.followers)}
                  </TableCell>
                  <TableCell className="text-app-small max-w-40">
                    {row.niche ?? <span className="text-lv-text-2">–</span>}
                    {row.language ? (
                      <span className="text-lv-text-2 block">
                        {row.language}
                      </span>
                    ) : null}
                  </TableCell>
                  <TableCell>
                    <StatusPill status={row.status} />
                    {row.priority === 'high' ? (
                      <span className="text-lv-text-2 text-app-small block">
                        High priority
                      </span>
                    ) : null}
                  </TableCell>
                  <TableCell className="text-app-small whitespace-nowrap">
                    {row.lastContactedAt ? (
                      <LocalTime iso={row.lastContactedAt} />
                    ) : (
                      <span className="text-lv-text-2">–</span>
                    )}
                  </TableCell>
                  <TableCell className="text-app-small whitespace-nowrap">
                    <LocalTime iso={row.createdAt} />
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
        <TablePagination base={BASE} query={query} shown={shown} noun="leads" />
      </section>

      <details
        id="research-batches"
        className={cn(card, 'group/batches')}
        data-research-batches
        open={Boolean(batchQ || query.rest.bpage) || undefined}
      >
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 [&::-webkit-details-marker]:hidden">
          <h2 className="text-app-heading m-0 font-semibold">
            Research batches ({batches.length})
          </h2>
          <span
            className={buttonClasses('outline', 'pointer-events-none')}
            aria-hidden="true"
          >
            <span className="group-open/batches:hidden">Show</span>
            <span className="hidden group-open/batches:inline">Hide</span>
          </span>
        </summary>
        <p className="m-0">
          A batch is one research request, in the brief’s own words. Leads added
          with it are counted, and so are creators it found who were already
          here.
        </p>
        <NewBatchForm />
        {batches.length ? (
          <>
            <TableSearchForm className="flex w-full max-w-full min-w-0 items-center gap-2 sm:w-80 sm:flex-none">
              <label htmlFor="batch-search" className="sr-only">
                Search research batches
              </label>
              <TableSearchInput
                id="batch-search"
                name="bq"
                defaultValue={batchQ}
                placeholder="Search briefs"
              />
              {Object.entries(batchKeep).map(([name, value]) => (
                <input key={name} type="hidden" name={name} value={value} />
              ))}
              <button type="submit" className={buttonClasses('secondary')}>
                Search
              </button>
            </TableSearchForm>
            <Table label="Research batches" stack data-batch-table>
              <TableCaption>Research batches, newest first</TableCaption>
              <TableHeader>
                <TableRow>
                  <TableHead>Brief</TableHead>
                  <TableHead>Started</TableHead>
                  <TableHead>Found</TableHead>
                  <TableHead>
                    <span className="sr-only">Actions</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {batchPage.rows.length === 0 ? (
                  <TableEmpty colSpan={4}>
                    No batch matches. Try other words.
                  </TableEmpty>
                ) : (
                  batchPage.rows.map((one) => (
                    <TableRow key={one.id} data-batch={one.id}>
                      <TableCell label="Brief" className="max-w-md">
                        <span className="break-words">{one.brief}</span>
                      </TableCell>
                      <TableCell
                        label="Started"
                        className="text-app-small whitespace-nowrap"
                      >
                        <LocalTime iso={one.createdAt} />
                        <span className="text-lv-text-2 block">
                          {one.createdVia === 'agent'
                            ? 'by an agent'
                            : 'by hand'}
                        </span>
                      </TableCell>
                      <TableCell
                        label="Found"
                        className="text-app-small tabular-nums"
                      >
                        {one.added} new, {one.alreadyThere} already here
                      </TableCell>
                      <TableCell label="Actions">
                        <RowActions
                          more={[
                            <Link
                              key="add"
                              href={`/staff/leads/new?batch=${one.id}`}
                              className={link}
                            >
                              Add a lead to it
                            </Link>,
                          ]}
                        >
                          <Link
                            href={`${BASE}?batch=${one.id}`}
                            className={link}
                          >
                            Show its leads
                          </Link>
                        </RowActions>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
            {batchPage.pages > 1 || batchQ ? (
              <TablePagination
                query={query}
                href={batchHref}
                shown={batchPage}
                noun="batches"
              />
            ) : null}
          </>
        ) : null}
      </details>
    </main>
  );
}
