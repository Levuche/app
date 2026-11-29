import { isSafeHref } from '@levuche/ui';
import type { Metadata } from 'next';
import Link from 'next/link';
import { siteStore } from '@/lib/db';
import { emptyLegalForm, legalLinks, readLegal } from '@/lib/legal';
import { database, getSite, SITE_EDIT } from '@/lib/sites';
import { PoliciesForm } from './policies-form';

type Props = { params: Promise<{ workspaceId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { site } = await getSite((await params).workspaceId);
  return { title: `Policies for ${site.name}` };
}

const link = 'text-lv-link font-semibold underline-offset-4 hover:underline';

/**
 * The site's own policies (#10): links to the Privacy policy, Terms, Refund
 * policy and Legal notice the creator already has, which the page lists at
 * its foot before Levuche's own. Admins and editors change them; viewers
 * see them. They reach visitors with the next publish.
 */
export default async function PoliciesPage({ params }: Props) {
  const { workspaceId } = await params;
  const { site, can } = await getSite(workspaceId);
  const saved = readLegal(
    await siteStore(await database(), { workspaceId }).legal(site.id),
    isSafeHref
  );
  const links = legalLinks(saved, isSafeHref);

  return (
    <main className="px-gutter max-w-form py-page mx-auto flex w-full flex-1 flex-col gap-6">
      <div className="flex flex-col gap-1">
        <Link
          href={`/sites/${workspaceId}`}
          className={`${link} text-small self-start`}
        >
          Back to {site.name}
        </Link>
        <h1 className="text-title m-0 break-words">Your policies</h1>
      </div>
      <p className="m-0">
        Link to the policies you already have, on your own website or in a
        shared document. Your page lists them at the bottom, and Levuche’s own
        terms, privacy and cookie policy follow in small print. Changes show on
        your page once you publish.
      </p>
      {can(SITE_EDIT) ? (
        <PoliciesForm
          workspaceId={workspaceId}
          initial={emptyLegalForm(saved)}
        />
      ) : (
        <section aria-labelledby="policy-links" className="flex flex-col gap-3">
          <h2 id="policy-links" className="text-lead m-0 font-bold">
            Policy links
          </h2>
          <p className="m-0">You can look at this site, but not change it.</p>
          {links.length ? (
            <ul className="m-0 flex flex-col gap-2 pl-5">
              {links.map((one) => (
                <li key={one.kind}>
                  <span className="font-semibold">{one.label}:</span>{' '}
                  <a
                    href={one.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-lv-link font-semibold break-all underline underline-offset-4"
                  >
                    {one.href}
                  </a>
                </li>
              ))}
            </ul>
          ) : (
            <p className="m-0">This site doesn’t link to any policies yet.</p>
          )}
        </section>
      )}
    </main>
  );
}
