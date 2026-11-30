import type { Metadata } from 'next';
import Link from 'next/link';
import { GuideLink } from '@/components/guide-link';
import { SiteTabs } from '@/components/site-tabs';
import { MAX_POLICIES, SUGGESTED_KINDS } from '@/lib/policies';
import { policyStore } from '@/lib/policy-store';
import { database, getSite, SITE_EDIT } from '@/lib/sites';
import { NewPolicyForm } from './new-policy-form';

type Props = { params: Promise<{ workspaceId: string }> };

export const metadata: Metadata = { title: 'New policy' };

/**
 * A new policy (#10): one of the four Levuche suggests that the page
 * doesn't have yet, or anything else under a title of the creator's own.
 */
export default async function NewPolicyPage({ params }: Props) {
  const { workspaceId } = await params;
  const { site, can } = await getSite(workspaceId);
  const policies = await policyStore(await database(), { workspaceId }).list(
    site.id
  );
  const have = new Set(policies.map((policy) => policy.kind));
  const back = `/sites/${workspaceId}/settings?open=policies#policies`;
  const full = policies.length >= MAX_POLICIES;

  return (
    <>
      <SiteTabs workspaceId={workspaceId} current="settings" />
      <main className="px-gutter max-w-layout py-page mx-auto flex w-full flex-1 flex-col gap-6">
        <Link
          href={back}
          className="text-lv-link font-semibold underline-offset-4 hover:underline"
        >
          Back to Settings
        </Link>
        <div className="flex max-w-2xl flex-wrap items-end justify-between gap-2">
          <h1 className="text-title m-0">New policy</h1>
          <GuideLink guide="policies" />
        </div>
        {!can(SITE_EDIT) ? (
          <p className="m-0">You can look at this page, but not change it.</p>
        ) : full ? (
          <p className="m-0">
            This page has {MAX_POLICIES} policies, as many as it can. Remove one
            to add another.
          </p>
        ) : (
          <NewPolicyForm
            workspaceId={workspaceId}
            kinds={SUGGESTED_KINDS.filter((kind) => !have.has(kind))}
          />
        )}
      </main>
    </>
  );
}
