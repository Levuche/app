import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { after } from 'next/server';
import { ArrowLeftIcon } from '@/components/app-icons';
import { GuideLink } from '@/components/guide-link';
import { SiteTabs } from '@/components/site-tabs';
import {
  answerQuery,
  isFiltered,
  readAnswerQuery,
  sectionNames,
} from '@/lib/answers-view';
import { buttonClasses } from '@/lib/button';
import {
  ANSWERS_MANAGE,
  ANSWERS_PER_PAGE,
  ANSWERS_VIEW,
  answerSections,
  answerText,
  findFormAnswers,
  markAnswersRead,
} from '@/lib/forms';
import { siteAddress } from '@/lib/handle';
import { database, getSite } from '@/lib/sites';
import { AnswerFilters } from './answer-filters';
import { AnswerList } from './answer-list';

type Props = {
  params: Promise<{ workspaceId: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { site } = await getSite((await params).workspaceId);
  return { title: `Answers for ${site.name}` };
}

const card =
  'bg-lv-card border-lv-border rounded-card p-card flex flex-col gap-3 border-2';

/**
 * What visitors sent through the page's forms (C7), newest first: every
 * answer is kept here, whether or not it's also emailed or posted to a
 * webhook. Searched, narrowed to a section or some days, and paged through
 * the address (answers-view.ts), so the CSV holds what's listed. Opening
 * the screen marks them read.
 */
export default async function AnswersPage({ params, searchParams }: Props) {
  const { workspaceId } = await params;
  const { site, can } = await getSite(workspaceId);
  // Visitors' answers are the page's audience (docs/ROLES.md): editors and
  // viewers get one line saying who can, and nothing of the answers.
  if (!can(ANSWERS_VIEW))
    return (
      <>
        <SiteTabs workspaceId={workspaceId} current="answers" />
        <main className="px-gutter max-w-layout py-page mx-auto flex w-full flex-1 flex-col gap-2">
          <h1 className="text-title m-0">Answers</h1>
          <p className="text-lv-text-2 m-0 max-w-2xl">
            Only the owner and admins can see what visitors send through this
            page’s forms.
          </p>
        </main>
      </>
    );
  const { filter, page } = readAnswerQuery((await searchParams) ?? {});
  const filtered = isFiltered(filter);
  const db = await database();
  const [sections, found, unread] = await Promise.all([
    answerSections(db, site.id),
    findFormAnswers(db, site.id, filter, {
      offset: (page - 1) * ANSWERS_PER_PAGE,
    }),
    db
      .prepare(
        'SELECT COUNT(*) AS n FROM form_answers WHERE site_id = ?1 AND read_at IS NULL'
      )
      .bind(site.id)
      .first<{ n: number }>()
      .then((row) => row?.n ?? 0),
  ]);
  if (unread) after(() => markAnswersRead(db, site.id));
  const nameOf = sectionNames(sections);
  const all = sections.reduce((sum, one) => sum + one.count, 0);
  const { answers, total } = found;
  const pages = Math.max(1, Math.ceil(total / ANSWERS_PER_PAGE));
  // Past the last page (the rest were just deleted): show the last one.
  if (page > pages)
    redirect(`/sites/${workspaceId}/answers${answerQuery(filter, pages)}`);
  const first = total ? (page - 1) * ANSWERS_PER_PAGE + 1 : 0;
  const last = Math.min(page * ANSWERS_PER_PAGE, total);
  const address = siteAddress(site.handle);
  const canManage = can(ANSWERS_MANAGE);
  const here = `/sites/${workspaceId}/answers`;
  return (
    <>
      <SiteTabs workspaceId={workspaceId} current="answers" />
      <main className="px-gutter max-w-layout py-page mx-auto flex w-full flex-1 flex-col gap-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex max-w-2xl flex-col gap-2">
            <div className="flex flex-wrap items-end gap-x-4 gap-y-1">
              <h1 className="text-title m-0">Answers</h1>
              <GuideLink guide="answers" />
            </div>
            <p className="text-lv-text-2 m-0">
              What visitors send through a Form, Contact form or Newsletter
              sign-up on your page. Add one on the Page tab.
            </p>
          </div>
          {all && canManage ? (
            <a
              href={`/api/sites/${workspaceId}/answers${answerQuery(filter)}`}
              download
              data-answers-csv
              className={buttonClasses('primary')}
            >
              {filtered ? 'Download these as CSV' : 'Download CSV'}
            </a>
          ) : null}
        </div>
        {all ? (
          <>
            <dl
              className="bg-lv-card border-lv-border rounded-card m-0 grid grid-cols-3 border-2 sm:max-w-xl"
              data-answers-totals
            >
              {(
                [
                  ['all', 'All answers', all],
                  ['new', 'New', unread],
                  ['sections', 'Sections', sections.length],
                ] as const
              ).map(([id, words, value], n) => (
                <div
                  key={id}
                  className={`flex min-w-0 flex-col gap-1 px-4 py-3 ${n ? 'border-lv-border border-s-2' : ''}`}
                >
                  <dt className="text-small text-lv-text-2 font-bold">
                    {words}
                  </dt>
                  <dd className="text-lead m-0 font-bold" data-total={id}>
                    {value}
                  </dd>
                </div>
              ))}
            </dl>
            <div className="grid items-start gap-6 lg:grid-cols-[18rem_minmax(0,1fr)]">
              <div className="lg:sticky lg:top-4">
                <AnswerFilters
                  // Drawn afresh for each filter, so Clear and Back empty
                  // the boxes too.
                  key={answerQuery(filter)}
                  workspaceId={workspaceId}
                  sections={sections.map((one) => ({
                    blockId: one.blockId,
                    name: nameOf(one.blockId),
                    count: one.count,
                  }))}
                  total={all}
                  section={filter.blockId ?? ''}
                  search={filter.search ?? ''}
                  from={filter.from ?? ''}
                  to={filter.to ?? ''}
                  filtered={filtered}
                />
              </div>
              <section
                aria-labelledby="answers-list"
                className="flex min-w-0 flex-col gap-4"
              >
                <h2 id="answers-list" className="sr-only">
                  The answers
                </h2>
                <p
                  role="status"
                  className="text-lv-text-2 m-0"
                  data-answers-showing
                >
                  {total
                    ? `Showing ${first}–${last} of ${total}${filtered ? ' that match' : ''}`
                    : filtered
                      ? 'No answers match. Try other words, another section or more days.'
                      : 'No answers on this page.'}
                </p>
                {answers.length ? (
                  <AnswerList
                    workspaceId={workspaceId}
                    canDelete={canManage}
                    answers={answers.map((one) => ({
                      id: one.id,
                      createdAt: one.createdAt,
                      isNew: !one.readAt,
                      section: nameOf(one.blockId),
                      from: `${address}${one.pagePath ? `/${one.pagePath}` : ''}`,
                      rows: one.answers.map((answer) => ({
                        label: answer.label,
                        text: answerText(answer),
                      })),
                    }))}
                  />
                ) : null}
                {pages > 1 ? (
                  <nav
                    aria-label="Pages of answers"
                    className="flex flex-wrap items-center justify-between gap-3"
                    data-answers-pages
                  >
                    {page > 1 ? (
                      <Link
                        href={`${here}${answerQuery(filter, page - 1)}`}
                        className={buttonClasses('outline')}
                        rel="prev"
                        data-page-prev
                      >
                        <ArrowLeftIcon />
                        Newer
                      </Link>
                    ) : (
                      <span />
                    )}
                    <span className="text-lv-text-2" aria-current="page">
                      Page {Math.min(page, pages)} of {pages}
                    </span>
                    {page < pages ? (
                      <Link
                        href={`${here}${answerQuery(filter, page + 1)}`}
                        className={buttonClasses('outline')}
                        rel="next"
                        data-page-next
                      >
                        Older
                        <ArrowLeftIcon className="rotate-180" />
                      </Link>
                    ) : (
                      <span />
                    )}
                  </nav>
                ) : null}
              </section>
            </div>
          </>
        ) : (
          <section className={`${card} max-w-2xl`} data-no-answers>
            <h2 className="text-lead m-0 font-bold">No answers yet</h2>
            <p className="m-0">
              They show here as soon as a visitor sends one. Add a Form, Contact
              form or Newsletter sign-up to your page, publish it, and try it on
              your live page.
            </p>
            <div>
              <Link
                href={`/sites/${workspaceId}/edit`}
                className={buttonClasses('primary')}
              >
                Add a form on the Page tab
              </Link>
            </div>
          </section>
        )}
      </main>
    </>
  );
}
