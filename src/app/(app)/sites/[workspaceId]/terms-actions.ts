'use server';

import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { currentSessionId, requireUser } from '@/lib/buildbase';
import { buildbase } from '@/lib/buildbase-config';
import { siteStore } from '@/lib/db';
import { loadTermsChange, sellingSources } from '@/lib/selling';
import { agreeToTerms } from '@/lib/selling/agree';
import { sellingRecords } from '@/lib/selling/records';
import { fromForm, refusedByThrowing } from '@/lib/site-action';
import {
  database,
  keepBeforeAgreeing,
  type SiteAccess,
  siteAction,
} from '@/lib/sites';

/**
 * Agree on the Home card's sheet (#198): the page's owner agrees to a new
 * Seller terms or fee version for the whole page, once. A server action,
 * so only a person's cookie session reaches it (an AI agent's token works
 * only at /mcp, which has no tool for this); the recorded actor is always
 * the dashboard, and agreeToTerms refuses any other. Only the owner agrees,
 * as the seller of record whose account gets paid (#438, decided in #431).
 */
export const agreeToSellerTerms = siteAction(
  'connectPayouts',
  { workspace: fromForm, refused: refusedByThrowing },
  async ({ site }: SiteAccess, form: FormData) => {
    const user = await requireUser();
    await agree(site, user.id, form);
  }
);

async function agree(site: SiteAccess['site'], userId: string, form: FormData) {
  const { workspaceId } = site;
  const db = await database();
  const country = (await headers()).get('cf-ipcountry');
  const actor = { userId, via: 'dashboard' } as const;
  const outcome = await agreeToTerms({
    actor,
    card: async () =>
      loadTermsChange({
        db,
        workspaceId,
        site,
        draft: () => siteStore(db, { workspaceId }).draft(site.id),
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
    keep: keepBeforeAgreeing,
  });
  revalidatePath(`/sites/${workspaceId}`, 'layout');
  redirect(`/sites/${workspaceId}?done=${outcome}`);
}
