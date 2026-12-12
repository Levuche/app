import type { Metadata } from 'next';
import Link from 'next/link';
import { listBatches } from '@/lib/lead-store';
import { database } from '@/lib/sites';
import { requireStaff } from '@/lib/staff-session';
import { NewLeadForm } from '../lead-forms';

export const metadata: Metadata = { title: 'Add lead' };

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/**
 * Add lead (plan section 6): a creator and their social accounts, by hand.
 * Every account is checked against the dashboard before anything is saved.
 */
export default async function NewLeadPage({ searchParams }: Props) {
  await requireStaff();
  const params = await searchParams;
  const batches = await listBatches(await database(), 50);
  const batch =
    typeof params.batch === 'string' &&
    batches.some((one) => one.id === params.batch)
      ? params.batch
      : undefined;
  return (
    <main className="font-app max-w-app-content mx-auto flex w-full flex-1 flex-col gap-6 p-4 md:p-6">
      <div className="flex flex-col gap-2">
        <Link
          href="/staff/leads"
          className="text-lv-link font-semibold underline-offset-4 hover:underline"
        >
          ← Leads
        </Link>
        <h1 className="font-app-display text-app-display text-lv-text m-0 font-semibold">
          Add lead
        </h1>
        <p className="text-lv-text-2 m-0 max-w-prose">
          Keep only what the creator shows in public. If any account is already
          a lead, nothing is saved and you get a link to that lead.
        </p>
      </div>
      <div className="bg-lv-surface border-lv-line rounded-app-lg p-card border">
        <NewLeadForm
          batches={batches.map((one) => ({ id: one.id, brief: one.brief }))}
          batch={batch}
        />
      </div>
    </main>
  );
}
