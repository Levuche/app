import type { Metadata } from 'next';
import { after } from 'next/server';
import { SiteTabs } from '@/components/site-tabs';
import {
  ANSWERS_VIEW,
  answerText,
  listFormAnswers,
  markAnswersRead,
} from '@/lib/forms';
import { siteAddress } from '@/lib/handle';
import { database, getSite } from '@/lib/sites';

type Props = { params: Promise<{ workspaceId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { site } = await getSite((await params).workspaceId);
  return { title: `Answers for ${site.name}` };
}

/** When an answer came in, in the creator's words. */
const sentOn = (at: string) =>
  new Date(at).toLocaleString('en-GB', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'UTC',
  });

/**
 * What visitors sent through the page's forms (C7), newest first: every
 * answer is kept here, whether or not it's also emailed or posted to a
 * webhook. Opening the screen marks them read.
 */
export default async function AnswersPage({ params }: Props) {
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
  const db = await database();
  const answers = await listFormAnswers(db, site.id, { limit: 100 });
  const unread = new Set(
    answers.filter((one) => !one.readAt).map((one) => one.id)
  );
  if (unread.size) after(() => markAnswersRead(db, site.id));
  const address = siteAddress(site.handle);
  return (
    <>
      <SiteTabs workspaceId={workspaceId} current="answers" />
      <main className="px-gutter max-w-layout py-page mx-auto flex w-full flex-1 flex-col gap-6">
        <div className="flex max-w-2xl flex-col gap-2">
          <h1 className="text-title m-0">Answers</h1>
          <p className="text-lv-text-2 m-0">
            What visitors send through a form on your page. Add a Form section
            on the Page tab to ask your own questions.
          </p>
        </div>
        {answers.length ? (
          <ol className="m-0 flex max-w-2xl list-none flex-col gap-4 p-0">
            {answers.map((one) => (
              <li
                key={one.id}
                data-answer
                className="border-lv-border bg-lv-card rounded-tile flex flex-col gap-3 border-2 p-4"
              >
                <p className="text-small text-lv-text-2 m-0">
                  {unread.has(one.id) ? (
                    <span className="text-lv-text me-2 font-bold">New</span>
                  ) : null}
                  {sentOn(one.createdAt)} UTC, from {address}
                  {one.pagePath ? `/${one.pagePath}` : ''}
                </p>
                <dl className="m-0 flex flex-col gap-2">
                  {one.answers.map((answer, n) => (
                    <div key={n} className="flex flex-col">
                      <dt className="font-semibold">{answer.label}</dt>
                      <dd className="m-0 [overflow-wrap:anywhere] whitespace-pre-line">
                        {answerText(answer)}
                      </dd>
                    </div>
                  ))}
                </dl>
              </li>
            ))}
          </ol>
        ) : (
          <p className="m-0 max-w-2xl" data-no-answers>
            No answers yet. They show here as soon as a visitor sends one.
          </p>
        )}
      </main>
    </>
  );
}
