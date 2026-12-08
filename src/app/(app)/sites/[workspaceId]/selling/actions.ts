'use server';

import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { requireUser } from '@/lib/buildbase';
import { recordHolder } from '@/lib/selling/holder';
import { sellingRecords } from '@/lib/selling/records';
import { agreeOnStartSelling } from '@/lib/selling/start-agree';
import { fromForm, refusedByThrowing } from '@/lib/site-action';
import { database, type SiteAccess, siteAction } from '@/lib/sites';
import { startSellingFor } from './load';

/**
 * Agree and continue on Start selling (#187). A server action, so only a
 * person's cookie session reaches it: an AI agent's token works only at
 * /mcp, which has no tool for this, and agreeOnStartSelling refuses any
 * actor but the dashboard. Only the page's owner agrees (`connectPayouts`,
 * decided in #431), checked with Buildbase on every call. Start selling is
 * worked out again here; nothing from the form is trusted but the tick
 * and what the page showed, which must still be what it shows now.
 */
export const agreeOnStart = siteAction(
  'connectPayouts',
  { workspace: fromForm, refused: refusedByThrowing },
  async (access: SiteAccess, form: FormData) => {
    const user = await requireUser();
    const { site } = access;
    const { workspaceId } = site;
    const db = await database();
    const country = (await headers()).get('cf-ipcountry');
    const actor = { userId: user.id, via: 'dashboard' } as const;
    const outcome = await agreeOnStartSelling({
      actor,
      given: {
        ticked: form.get('agree') === 'yes',
        version: String(form.get('version') ?? ''),
        textHash: String(form.get('textHash') ?? ''),
        feeRuleHash: String(form.get('feeRuleHash') ?? ''),
      },
      load: () => startSellingFor(access),
      country: country && /^[A-Z]{2}$/.test(country) ? country : null,
      record: (given) =>
        sellingRecords(db, workspaceId).recordConsent(actor, site.id, given),
      holder: () =>
        recordHolder(db, site.id, user.id, new Set(access.memberNames.keys())),
    });
    revalidatePath(`/sites/${workspaceId}`, 'layout');
    redirect(`/sites/${workspaceId}/selling?done=${outcome}#sellerTerms`);
  }
);
