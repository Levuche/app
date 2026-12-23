import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { GuideLink } from '@/components/guide-link';
import { buttonClasses } from '@/lib/button';
import { siteAddress } from '@/lib/handle';
import { policyDay } from '@/lib/policies';
import { TOO_FAST } from '@/lib/site-action';
import { pageOf } from '@/lib/table';
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TablePagination,
  TableRow,
} from '@/components/data-table';
import { canRepublish, policyStore } from '@/lib/policy-store';
import { database, getSite, SITE_EDIT } from '@/lib/sites';
import {
  discardPolicyDraft,
  putOnLivePage,
  removePolicy,
  startPolicyVersion,
} from '../policy-actions';
import { PolicyEditor } from './policy-editor';
import { ReadOnlyNotice } from '@/components/role-notice';
import { PressOnce } from '@/components/press-once';

type Props = {
  params: Promise<{ workspaceId: string; policyId: string }>;
  searchParams: Promise<{
    version?: string | string[];
    done?: string | string[];
    hpage?: string | string[];
  }>;
};

const first = (value: string | string[] | undefined) =>
  Array.isArray(value) ? value[0] : value;

/** The policy, read once per request: its title and the screen both ask. */
const load = cache(async (workspaceId: string, policyId: string) => {
  const { site, can, paid, ownerName, who } = await getSite(workspaceId);
  const store = policyStore(await database(), { workspaceId });
  const policy = await store.get(site.id, policyId);
  if (!policy) notFound();
  return { site, can, paid, ownerName, who, store, policy };
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { workspaceId, policyId } = await params;
  const { policy } = await load(workspaceId, policyId);
  return { title: policy.draft?.title ?? policy.history[0]?.title ?? 'Policy' };
}

/** What the last action did, from ?done=. */
const DONE: Record<string, string> = {
  created: 'Your policy is started. Changes save as you type.',
  published:
    'Published. Visitors see this version once your page is published with it.',
  started: 'A new draft is started from the newest version.',
  discarded: 'The draft is thrown away.',
  'on-page':
    'Your live page shows this policy, so it can’t be removed yet. Take it off your live page first.',
  'on-page-now':
    'Published, and your live page shows it now. Nothing else on your page changed.',
  'off-page-now':
    'Your live page doesn’t show this policy any more. Nothing else on your page changed.',
  'not-on-page':
    'That didn’t reach your live page. Reload the page and try again.',
  'read-only': 'Only the owner, admins and editors can change policies.',
  'too-fast': TOO_FAST,
};

const link = 'text-lv-link font-semibold underline-offset-4 hover:underline';

/**
 * One policy (#10): its draft to write in, or its newest published version
 * with Start a new version, then every published version, which the page
 * shows, and a way to remove it. ?version=N reads a published version.
 */
export default async function PolicyPage({ params, searchParams }: Props) {
  const { workspaceId, policyId } = await params;
  const query = await searchParams;
  const { site, can, paid, ownerName, who, store, policy } = await load(
    workspaceId,
    policyId
  );
  const editable = can(SITE_EDIT);
  // "Put it on my live page now" makes a new page version from the live one.
  const live = editable && paid && canRepublish(site);
  const asked = Number(first(query.version));
  const reading = Number.isInteger(asked) && asked > 0 ? asked : null;
  const newest = policy.history[0];
  const shown = reading ?? (policy.draft || !newest ? null : newest.number);
  const version = shown ? await store.version(site.id, policyId, shown) : null;
  if (reading && !version) notFound();
  const title = policy.draft?.title ?? version?.title ?? 'Policy';
  const said = DONE[first(query.done) ?? ''];
  const here = `/sites/${workspaceId}/policies/${policyId}`;
  // Ten versions to a page, newest first (#945).
  const history = pageOf(
    policy.history,
    Number.parseInt(first(query.hpage) ?? '', 10) || 1,
    10
  );
  const address = siteAddress(site.handle);
  const ids = (
    <>
      <input type="hidden" name="workspaceId" value={workspaceId} />
      <input type="hidden" name="policyId" value={policyId} />
    </>
  );

  return (
    <>
      <main className="font-app max-w-app-content mx-auto flex w-full flex-1 flex-col gap-6 p-4 md:p-6">
        <Link
          href={`/sites/${workspaceId}/settings?open=policies#policies`}
          className={`${link} self-start`}
        >
          Back to Settings
        </Link>
        <div className="flex max-w-3xl flex-col gap-2">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <h1 className="font-app-display text-app-display text-lv-text m-0 font-semibold break-words">
              {title}
            </h1>
            <GuideLink guide="policies" />
          </div>
          <p className="text-lv-text-2 m-0">
            {policy.liveNumber
              ? `Your live page shows version ${policy.liveNumber}.`
              : 'Not on your page yet.'}
            {policy.draft ? ' You’re writing a new draft.' : null}
          </p>
        </div>
        <p role="status" className="m-0 max-w-3xl font-semibold empty:hidden">
          {said}
        </p>
        {editable ? null : (
          <ReadOnlyNotice ownerName={ownerName} thing="this policy" />
        )}
        <p className="bg-lv-surface-2 rounded-app-md m-0 max-w-3xl p-4">
          This is a starting point, not legal advice. You’re responsible for
          what your policy says, so check it fits what you do and where you and
          your visitors are.
        </p>

        <div className="flex max-w-3xl flex-col gap-6">
          {version ? (
            <section
              aria-labelledby="policy-version"
              className="flex flex-col gap-3"
            >
              <h2 id="policy-version" className="text-heading m-0">
                Version {version.number}
                {version.number === policy.liveNumber
                  ? ', on your live page'
                  : ''}
              </h2>
              <p className="text-lv-text-2 m-0">
                Published {policyDay(version.publishedAt ?? '')} by{' '}
                {who(version.publishedBy)}
                {version.note ? `: ${version.note}` : ''}. Its address is{' '}
                <span className="break-all">
                  {address}/{version.slug}
                </span>
                .
              </p>
              {version.description ? (
                <p className="m-0 font-semibold">{version.description}</p>
              ) : null}
              <div
                data-policy-text
                className="border-lv-line bg-lv-surface rounded-app-md border p-4 font-mono leading-relaxed break-words whitespace-pre-wrap"
              >
                {version.body || 'No text.'}
              </div>
              <div className="flex flex-wrap gap-3">
                {editable && !policy.draft ? (
                  <form action={startPolicyVersion}>
                    <input
                      type="hidden"
                      name="workspaceId"
                      value={workspaceId}
                    />
                    <input type="hidden" name="policyId" value={policyId} />
                    <PressOnce
                      busy="Starting…"
                      className={buttonClasses('primary')}
                    >
                      Start a new version
                    </PressOnce>
                  </form>
                ) : null}
                {live && !reading && version.number !== policy.liveNumber ? (
                  <form action={putOnLivePage}>
                    {ids}
                    <PressOnce
                      busy="Putting it on…"
                      className={buttonClasses('outline')}
                    >
                      Put it on my live page now
                    </PressOnce>
                  </form>
                ) : null}
                {reading ? (
                  <Link href={here} className={buttonClasses('outline')}>
                    {policy.draft ? 'Back to your draft' : 'Back to the newest'}
                  </Link>
                ) : null}
              </div>
            </section>
          ) : policy.draft && editable ? (
            <PolicyEditor
              workspaceId={workspaceId}
              policyId={policyId}
              draft={policy.draft}
              savedAt={policy.draft.updatedAt}
              next={(newest?.number ?? 0) + 1}
              address={address}
              live={live}
            />
          ) : policy.draft ? (
            <section
              aria-labelledby="policy-draft"
              className="flex flex-col gap-3"
            >
              <h2 id="policy-draft" className="text-heading m-0">
                Draft
              </h2>
              <div
                data-policy-text
                className="border-lv-line bg-lv-surface rounded-app-md border p-4 font-mono leading-relaxed break-words whitespace-pre-wrap"
              >
                {policy.draft.body || 'No text.'}
              </div>
            </section>
          ) : null}

          {editable && policy.draft && newest && !reading ? (
            <form action={discardPolicyDraft}>
              <input type="hidden" name="workspaceId" value={workspaceId} />
              <input type="hidden" name="policyId" value={policyId} />
              <PressOnce
                busy="Throwing it away…"
                className={buttonClasses('quiet')}
              >
                Throw away this draft
              </PressOnce>
            </form>
          ) : null}

          <section
            aria-labelledby="policy-history"
            className="flex flex-col gap-3"
          >
            <h2 id="policy-history" className="text-heading m-0">
              Versions
            </h2>
            {policy.history.length ? (
              <>
                <Table label="Versions" stack data-policy-versions>
                  <TableCaption>Versions</TableCaption>
                  <TableHeader>
                    <tr>
                      <TableHead>Version</TableHead>
                      <TableHead>Published</TableHead>
                      <TableHead>Note</TableHead>
                      <TableHead>
                        <span className="sr-only">Read</span>
                      </TableHead>
                    </tr>
                  </TableHeader>
                  <TableBody>
                    {history.rows.map((one) => (
                      <TableRow key={one.id} data-policy-version={one.number}>
                        <TableCell className="font-semibold">
                          Version {one.number}
                          {one.number === policy.liveNumber
                            ? ' · On your live page'
                            : ''}
                        </TableCell>
                        <TableCell
                          label="Published"
                          className="text-lv-text-2 text-app-small"
                        >
                          {policyDay(one.publishedAt)}, by{' '}
                          {who(one.publishedBy)}
                        </TableCell>
                        <TableCell
                          label="Note"
                          className="text-lv-text-2 text-app-small break-words"
                        >
                          {one.note || '–'}
                        </TableCell>
                        <TableCell className="text-right">
                          {one.number === shown ? (
                            <span className="text-lv-text-2 text-app-small">
                              Showing
                            </span>
                          ) : (
                            <Link
                              href={`${here}?version=${one.number}`}
                              className={link}
                              aria-label={`Read version ${one.number}`}
                            >
                              Read
                            </Link>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
                {history.pages > 1 ? (
                  <TablePagination
                    query={{ q: '', state: '', page: history.page }}
                    href={({ page: to }) =>
                      `${here}?${new URLSearchParams({
                        ...(shown ? { version: String(shown) } : {}),
                        ...(to && to > 1 ? { hpage: String(to) } : {}),
                      })}#policy-history`
                    }
                    shown={history}
                    noun="versions"
                  />
                ) : null}
              </>
            ) : (
              <p className="m-0">
                None published yet. Publish your draft when it’s ready.
              </p>
            )}
          </section>

          {editable ? (
            <section
              aria-labelledby="policy-remove"
              className="flex flex-col gap-3"
            >
              <h2 id="policy-remove" className="text-heading m-0">
                Remove this policy
              </h2>
              <p className="m-0">
                {policy.liveNumber
                  ? 'Your live page shows this policy. Take it off your live page first, then remove it here.'
                  : 'It comes off this list. Earlier versions of your page that showed it keep it.'}
              </p>
              {policy.liveNumber && live ? (
                <form action={putOnLivePage}>
                  {ids}
                  <input type="hidden" name="keep" value="false" />
                  <PressOnce
                    busy="Taking it off…"
                    className={buttonClasses('outline')}
                  >
                    Take it off my live page now
                  </PressOnce>
                </form>
              ) : null}
              {!policy.liveNumber ? (
                <form action={removePolicy}>
                  <input type="hidden" name="workspaceId" value={workspaceId} />
                  <input type="hidden" name="policyId" value={policyId} />
                  <PressOnce
                    busy="Removing…"
                    className={buttonClasses('danger')}
                  >
                    Remove {title}
                  </PressOnce>
                </form>
              ) : null}
            </section>
          ) : null}
        </div>
      </main>
    </>
  );
}
