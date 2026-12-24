import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { PageLayouts } from '@levuche/ui';
import { CreatorPage } from '@/components/creator-page';
import { pageBlocks, pageOverlaySheets } from '@/components/page-blocks';
import { hiddenLinks } from '@/lib/locked-link';
import { siteAddress } from '@/lib/handle';
import { EXAMPLE_VERSION, REPORT_REASONS, reportCopy } from '@/lib/moderation';
import { database } from '@/lib/sites';
import { requireStaff } from '@/lib/staff-session';

type Props = { params: Promise<{ id: string }> };

export const metadata: Metadata = {
  title: 'Reported page',
  referrer: 'no-referrer',
};

/**
 * The copy of a site a report was made against (#33), as visitors saw it
 * then: the reported page, or the home page if that page is gone. A report
 * made on a policy's address shows that policy's version, as the page
 * version showed it (#10). Staff only.
 */
export default async function ReportedPage({ params }: Props) {
  await requireStaff();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const copy = await reportCopy(await database(), id);
  if (!copy) notFound();
  const policy = copy.path
    ? copy.policies.find((one) => one.slug === copy.path)
    : undefined;
  const page = policy
    ? undefined
    : (copy.snapshot.pages.find((one) => one.path === copy.path) ??
      copy.snapshot.pages.find((one) => one.path === ''));

  return (
    <div className="flex flex-col">
      <div
        role="note"
        className="bg-lv-surface-2 text-lv-text px-gutter text-app-small flex flex-col gap-1 py-3"
      >
        <p className="m-0 font-semibold">
          {siteAddress(copy.handle)}
          {copy.path ? `/${copy.path}` : ''},{' '}
          {copy.version === EXAMPLE_VERSION
            ? 'the showcase example'
            : `version ${copy.version}`}
          , as reported for {REPORT_REASONS[copy.reason].toLowerCase()}.
        </p>
        {copy.policies.length ? (
          <p data-report-policies className="m-0">
            Policies on this version:{' '}
            {copy.policies
              .map((one) => `${one.title}, version ${one.number}`)
              .join('; ')}
            .
          </p>
        ) : null}
        <Link
          href="/staff"
          className="text-lv-link font-semibold underline-offset-4 hover:underline"
        >
          Back to reports
        </Link>
      </div>
      {policy ? (
        <article
          data-report-policy
          className="font-app mx-auto flex w-full max-w-3xl flex-col gap-3 p-4 md:p-6"
        >
          <h1 className="font-app-display text-app-title text-lv-text m-0 font-semibold break-words">
            {policy.title}
          </h1>
          <p className="text-lv-text-2 m-0">Version {policy.number}</p>
          {policy.description ? (
            <p className="m-0 font-semibold">{policy.description}</p>
          ) : null}
          <div className="border-lv-line bg-lv-surface rounded-app-md border p-4 font-mono leading-relaxed break-words whitespace-pre-wrap">
            {policy.body || 'No text.'}
          </div>
        </article>
      ) : page ? (
        // Back to the size the page has on levuche.page, out of the app's.
        <div className="text-body">
          <HiddenLinks blocks={page.blocks} />
          <CreatorPage
            blocks={pageBlocks(page.blocks)}
            overlays={pageOverlaySheets(page.blocks)}
            frame={page.frame}
            layouts={page.layouts as PageLayouts}
          />
        </div>
      ) : (
        <p className="px-gutter">This copy has no page to show.</p>
      )}
    </div>
  );
}

/**
 * The links behind codes on the page (locked links, #513), which the page
 * itself never shows, so the team can judge them too.
 */
function HiddenLinks({
  blocks,
}: {
  blocks: Parameters<typeof hiddenLinks>[0];
}) {
  const links = hiddenLinks(blocks);
  if (!links.length) return null;
  return (
    <div
      data-hidden-links
      className="border-lv-line rounded-app-md text-app-small m-4 border p-3"
    >
      <p className="m-0 font-semibold">Links behind a code on this page</p>
      <ul className="m-0 flex list-disc flex-col gap-1 ps-5">
        {links.map((one) => (
          <li key={one.id} className="break-all">
            {one.label}: {one.href}
          </li>
        ))}
      </ul>
    </div>
  );
}
