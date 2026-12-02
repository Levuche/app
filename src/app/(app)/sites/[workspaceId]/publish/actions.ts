'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { BILLING_MANAGE, checkoutRefusal, refusalTag } from '@/lib/billing';
import { bb, currentSessionId, requireUser } from '@/lib/buildbase';
import { buildbase } from '@/lib/buildbase-config';
import { siteStore } from '@/lib/db';
import { keptFiles, sweepFiles } from '@/lib/files';
import { policyStore } from '@/lib/policy-store';
import { draftFiles, publishProblems } from '@/lib/publish';
import { loadSellingContext, sellingSources } from '@/lib/selling';
import {
  needsSellingCheck,
  salesSeen,
  sellingRefusal,
} from '@/lib/selling/gates';
import { appUrl } from '@/lib/site';
import { chosenPolicies } from '../policies/policy-pins';
import {
  database,
  fileBucket,
  getSite,
  SITE_EDIT,
  siteAddOn,
} from '@/lib/sites';

/*
 * Publishing (#21): each action checks with Buildbase, on every call, that
 * the signed-in creator may change this site (SITE_EDIT: admins and
 * editors), whatever the page showed, and nothing goes live on a site that
 * hasn't been bought (#19), checked with Buildbase the same way. Nothing
 * needs clearing after a publish or rollback: the levuche.page Worker caches
 * each page under its version number (sites/src/serve.ts), so the next
 * visit reads the new version.
 */

async function editable(form: FormData) {
  const workspaceId = String(form.get('workspaceId') ?? '');
  const [{ site, can, paid, memberNames }, user] = await Promise.all([
    getSite(workspaceId),
    requireUser(),
  ]);
  if (!can(SITE_EDIT))
    throw new Error('You can look at this page, but not change it.');
  return {
    workspaceId,
    site,
    paid,
    can,
    user,
    members: new Set(memberNames.keys()),
    store: siteStore(await database(), { workspaceId }),
  };
}

/**
 * Back to where the action was taken, saying what it did: Publish, or the
 * row of Settings that holds earlier versions and the private link.
 */
function done(
  workspaceId: string,
  outcome: string,
  from: 'publish' | 'versions' = 'publish'
): never {
  revalidatePath(`/sites/${workspaceId}`, 'layout');
  redirect(
    from === 'publish'
      ? `/sites/${workspaceId}/publish?done=${outcome}`
      : `/sites/${workspaceId}/settings?open=versions&done=${outcome}#versions`
  );
}

/**
 * Publishes the draft as the next version, when it passes every check:
 * the draft's own, then the selling checks (#192) for a page that sells or
 * has pack sections. A page of free sections publishes as before: the
 * selling checks read nothing and ask Buildbase nothing for it.
 */
export async function publishSite(form: FormData) {
  const { workspaceId, site, paid, user, members, store } =
    await editable(form);
  const db = await database();
  const draft = await store.draft(site.id);
  // The same list as the Publish sheet (sellingGates): any line, or no
  // answer from Buildbase, and nothing goes out.
  const selling =
    draft && needsSellingCheck(draft)
      ? await loadSellingContext({
          db,
          workspaceId,
          site,
          draft,
          legal: draft.legal,
          policies: await policyStore(db, { workspaceId }).list(site.id),
          paid,
          members,
          env: process.env,
          sources: sellingSources({
            serverUrl: buildbase.serverUrl,
            sessionId: await currentSessionId(),
          }),
        })
      : null;
  const refused = selling ? sellingRefusal(selling.check) : null;
  if (refused) done(workspaceId, refused);
  if (!paid) done(workspaceId, 'needs-buying');
  // The creator approves what AI agents changed (docs/AGENTS.md): if one
  // changed the draft after the list was shown, nothing goes out. The
  // editor's own sheet sends no list, so any agent change stops it.
  const newest = (await store.agentChanges(site.id, site.livePublishedAt)).at(
    -1
  );
  if (String(form.get('agentSeen') ?? '') !== (newest?.changedAt ?? ''))
    done(workspaceId, 'agent-changed');
  const kept = draft ? await keptFiles(db, site.id, draftFiles(draft)) : null;
  if (!draft || publishProblems(draft, kept ?? undefined).length > 0)
    redirect(`/sites/${workspaceId}/publish`);
  // What goes on sale is what the creator was shown: the Put on sale
  // presses listed when the sheet opened, pinned to the new version.
  const check = selling?.check ?? { state: 'free' as const };
  if (
    check.state !== 'free' &&
    String(form.get('sellingSeen') ?? '') !== salesSeen(check)
  )
    done(workspaceId, 'selling-changed');
  const note =
    String(form.get('note') ?? '')
      .trim()
      .slice(0, 200) || null;
  const number = await store.publish(
    site.id,
    user.id,
    note,
    chosenPolicies(form),
    check.state === 'checked'
      ? check.sales.map((sale) => sale.confirmationId)
      : []
  );
  // Pictures the new version and the draft no longer use can go (#24).
  if (number) await sweepFiles(await database(), await fileBucket(), site.id);
  done(workspaceId, number ? `published-${number}` : 'not-published');
}

/** Makes another version the live one; the draft stays as it is. */
export async function rollbackSite(form: FormData) {
  const { workspaceId, site, paid, store } = await editable(form);
  if (!paid) done(workspaceId, 'needs-buying');
  const number = Number(form.get('number'));
  const changed =
    Number.isInteger(number) && (await store.rollback(site.id, number));
  done(workspaceId, changed ? `live-${number}` : 'not-changed', 'versions');
}

/** Turns the private preview link on, with a new address, or off. */
export async function setPreviewLink(form: FormData) {
  const { workspaceId, site, store } = await editable(form);
  const on = form.get('on') === 'true';
  await store.setPreview(site.id, on);
  done(workspaceId, on ? 'preview-on' : 'preview-off', 'versions');
}

const backTo = (workspaceId: string, outcome: string) =>
  `${appUrl}/sites/${workspaceId}/publish?done=${outcome}`;

/**
 * Buys the site (#19): opens Buildbase's checkout for the add-on that
 * switches the `site` feature on, at the price Buildbase has for it, and
 * comes back here whether the creator pays or not. Only those who manage
 * the site's billing (its admins) can buy.
 */
export async function buySite(form: FormData) {
  const { workspaceId, paid, can } = await editable(form);
  if (paid) done(workspaceId, 'paid');
  if (!can(BILLING_MANAGE))
    throw new Error('Only admins of this page can buy it.');
  const offer = await siteAddOn(workspaceId);
  if (!offer?.purchasable) done(workspaceId, 'not-for-sale');

  let next: string;
  let why: string | null = null;
  try {
    const answer = await bb.addOns.purchase(workspaceId, {
      offerSlug: offer.slug,
      currency: offer.price?.currency,
      successUrl: backTo(workspaceId, 'paid'),
      cancelUrl: backTo(workspaceId, 'not-paid'),
      metadata: { workspaceId },
    });
    next =
      answer.kind === 'checkout'
        ? answer.url
        : answer.kind === 'payment_required'
          ? (answer.invoice.hosted_invoice_url ?? '')
          : backTo(workspaceId, 'paid');
  } catch (error) {
    // Buildbase's own words, status and code, so the log says why it said
    // no (the error alone logged only its stack).
    const refusal = checkoutRefusal(error);
    console.error(
      'Buildbase did not start the checkout',
      JSON.stringify({ workspaceId, offer: offer.slug, ...refusal })
    );
    why = refusalTag(refusal);
    next = '';
  }
  if (!/^https?:\/\//.test(next)) {
    if (!why)
      console.error(
        'Buildbase started the checkout with no address to open',
        JSON.stringify({ workspaceId, offer: offer.slug })
      );
    done(
      workspaceId,
      why ? `not-bought&why=${encodeURIComponent(why)}` : 'not-bought'
    );
  }
  redirect(next);
}
