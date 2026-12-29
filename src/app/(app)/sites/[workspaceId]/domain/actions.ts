'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { domainStore } from '@/lib/domain-store';
import {
  domainPaid,
  domainProblem,
  domainReady,
  makeVerifyCode,
  typedDomain,
} from '@/lib/domains';
import { removeHostname, saasConfig } from '@/lib/cloudflare-saas';
import {
  type CheckResult,
  checkDomain,
  domainsAreOpen,
  paidUntilOf,
} from '@/lib/site-domain';
import { fromForm } from '@/lib/site-action';
import { database, listAddOns, siteAction } from '@/lib/sites';
import { tellTeamLater } from '@/lib/tell-team';

/*
 * Connecting, checking and removing a page's own domain (#591). The owner
 * and admins only (`ownDomain`, app:site:manage), as for the page's address:
 * checked with Buildbase on every call, whatever the page showed. Buying
 * the year is buyAddOn('domain') in ../buy-actions.ts (`buy`).
 */

export interface DomainFormState {
  /** What's in the box: what was typed when it failed. */
  domain: string;
  said?: string;
  failed?: string;
}

const refused = (failed: string, _: DomainFormState, form: FormData) => ({
  domain: String(form.get('domain') ?? ''),
  failed,
});

const CHECKED: Record<CheckResult, { said?: string; failed?: string }> = {
  'not-owned': {
    failed:
      'We can’t see the first setting yet. Check it’s saved at the company you bought your domain from, then try again in a few minutes.',
  },
  pointing: {
    said: 'You own this domain. Now we’re waiting for the second setting, and making the address secure. This usually takes a few minutes, sometimes up to a day.',
  },
  ready: { said: 'Your domain is ready and shows your page.' },
  'cloudflare-failed': {
    failed:
      'We couldn’t make this address secure just now. Try again in a minute.',
  },
  closed: { failed: 'Own domains aren’t open on this address yet.' },
};

/** Connects the domain typed to the page, once its year is paid. */
export const connectDomain = siteAction(
  'ownDomain',
  { workspace: fromForm, refused },
  async (
    { site, paid },
    _: DomainFormState,
    form: FormData
  ): Promise<DomainFormState> => {
    const domain = typedDomain(String(form.get('domain') ?? ''));
    if (!domainsAreOpen()) return { domain, failed: CHECKED.closed.failed };
    if (!paid)
      return {
        domain,
        failed:
          'Buy your page first: an own domain is for pages that can go live.',
      };
    const problem = domainProblem(domain);
    if (problem) return { domain, failed: problem };
    const until = paidUntilOf(await listAddOns(site.workspaceId));
    if (until === undefined)
      return {
        domain,
        failed:
          'We couldn’t check your own domain just now. Reload and try again.',
      };
    if (!domainPaid({ paidUntil: until }))
      return {
        domain,
        failed: 'Choose Add your own domain first, then type your domain.',
      };
    const store = domainStore(await database(), site.id);
    const done = await store.connect(domain, makeVerifyCode(), until);
    if (done === 'taken')
      return {
        domain,
        failed: `${domain} is already connected to another Levuche page.`,
      };
    if (done === 'has-one')
      return {
        domain,
        failed:
          'This page already has a domain. Remove it first to use another.',
      };
    revalidatePath(`/sites/${site.workspaceId}`, 'layout');
    return {
      domain: '',
      said: `Added ${domain}. Now add the two settings below at the company you bought it from.`,
    };
  }
);

/** Checks the records and the certificate again (Check again). */
export const checkDomainNow = siteAction(
  'ownDomain',
  { workspace: fromForm, refused },
  async (
    {
      site,
      userId,
    }: { site: { id: string; workspaceId: string }; userId: string },
    ...rest: [DomainFormState, FormData]
  ): Promise<DomainFormState> => {
    void rest;
    const db = await database();
    const row = await domainStore(db, site.id).get();
    if (!row) return { domain: '', failed: 'This page has no domain yet.' };
    const result = await checkDomain(db, row);
    if (result === 'ready' && !domainReady(row))
      await tellTeamLater({
        workspaceId: site.workspaceId,
        by: userId,
        notice: { kind: 'domain', domain: row.hostname },
      });
    revalidatePath(`/sites/${site.workspaceId}`, 'layout');
    return { domain: '', ...CHECKED[result] };
  }
);

/** Removes the domain: the levuche.page address is the main one again. */
export const removeDomain = siteAction(
  'ownDomain',
  { workspace: fromForm, refused },
  async (
    { site }: { site: { id: string; workspaceId: string } },
    ...rest: [DomainFormState, FormData]
  ): Promise<DomainFormState> => {
    void rest;
    const db = await database();
    const store = domainStore(db, site.id);
    const row = await store.get();
    if (!row) return { domain: '' };
    if (row.cloudflareId) {
      try {
        await removeHostname(saasConfig(), row.cloudflareId);
      } catch (error) {
        console.error(
          JSON.stringify({
            message: 'Cloudflare did not remove the domain',
            site: site.id,
            error: error instanceof Error ? error.message : 'unknown',
          })
        );
        return {
          domain: '',
          failed:
            'We couldn’t remove the domain just now. Try again in a minute.',
        };
      }
    }
    await store.remove();
    revalidatePath(`/sites/${site.workspaceId}`, 'layout');
    // The form goes with the domain, so the page itself says it.
    redirect(`/sites/${site.workspaceId}/domain?done=removed`);
  }
);
