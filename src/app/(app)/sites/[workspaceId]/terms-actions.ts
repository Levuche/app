'use server';

import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { BILLING_MANAGE } from '@/lib/billing';
import { currentSessionId, requireUser } from '@/lib/buildbase';
import { buildbase } from '@/lib/buildbase-config';
import { siteStore } from '@/lib/db';
import { loadTermsChange, sellingSources } from '@/lib/selling';
import { agreeToTerms } from '@/lib/selling/agree';
import { sellingRecords } from '@/lib/selling/records';
import { database, getSite } from '@/lib/sites';

/**
 * Agree on the Home card's sheet (#198): the signed-in person agrees to a
 * new Seller terms or fee version for the whole page, once. A server
 * action, so only a person's cookie session reaches it (an AI agent's
 * token works only at /mcp, which has no tool for this); the recorded
 * actor is always the dashboard, and agreeToTerms refuses any other.
 * Only someone who can pay for the page agrees, as on Start selling.
 */
export async function agreeToSellerTerms(form: FormData) {
  const workspaceId = String(form.get('workspaceId') ?? '');
  const [{ site, can }, user] = await Promise.all([
    getSite(workspaceId),
    requireUser(),
  ]);
  if (!can(BILLING_MANAGE))
    throw new Error('Only someone who can pay for this page can agree.');
  const db = await database();
  const country = (await headers()).get('cf-ipcountry');
  const actor = { userId: user.id, via: 'dashboard' } as const;
  const outcome = await agreeToTerms({
    actor,
    card: async () =>
      loadTermsChange({
        db,
        workspaceId,
        site,
        draft: await siteStore(db, { workspaceId }).draft(site.id),
        sources: sellingSources({
          serverUrl: buildbase.serverUrl,
          sessionId: await currentSessionId(),
        }),
        env: process.env,
      }),
    given: {
      version: String(form.get('version') ?? ''),
      textHash: String(form.get('textHash') ?? ''),
      feeRuleHash: String(form.get('feeRuleHash') ?? ''),
    },
    country: country && /^[A-Z]{2}$/.test(country) ? country : null,
    record: (given) =>
      sellingRecords(db, workspaceId).recordConsent(actor, site.id, given),
  });
  revalidatePath(`/sites/${workspaceId}`, 'layout');
  redirect(`/sites/${workspaceId}?done=${outcome}`);
}
