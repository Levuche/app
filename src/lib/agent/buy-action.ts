// Buying a page (docs/AGENTS.md, "Ask or Allow", permission sites:billing). It never happens without the creator: the billing group always asks, the
// agent only files the request, and `run` refuses unless the creator is
// the one acting, on the confirm page in Levuche. Confirm opens Buildbase's
// checkout in the creator's own browser, where they pay. The agent never
// sees the checkout address or anything about the payment.
import { McpToolError } from '@buildbase/sdk/mcp';
import {
  addOnOffer,
  checkoutRefusal,
  mustBuyFor,
  NOT_SOLD_HERE_WORDS,
  PAGES_FEATURE,
  priceWords,
  whyNotForSale,
} from '../billing.ts';
import { siteAddress } from '../handle.ts';
import type { Actor } from '../ops/access.ts';
import { appUrl } from '../site.ts';
import {
  actorSite,
  type ActionEnv,
  type HeldAction,
  heldTool,
} from './held.ts';
import { siteIdInput } from './tools.ts';

const address = (handle: string) => `https://${siteAddress(handle)}`;

const backTo = (workspaceId: string, outcome: string) =>
  `${appUrl}/sites/${workspaceId}/publish?done=${outcome}`;

/** Nothing is bought from a place Levuche doesn't sell in. */
function openHere(env: ActionEnv) {
  if (env.closed)
    throw new McpToolError(NOT_SOLD_HERE_WORDS, { code: 'not_now' });
}

/** The page, checked for buying, with the add-on that sells it. */
async function buyable(actor: Actor, env: ActionEnv, siteId: unknown) {
  const access = await actorSite(actor, env.db, siteId, { allow: 'buy' });
  const { site, store } = access;
  // One page, or several with it (#6): what its draft needs to go live.
  const pages = (await store.pages(site.id)).filter((one) => !one.removed);
  const feature = mustBuyFor(access, pages.length);
  if (!feature)
    throw new McpToolError('This page has already been bought.', {
      code: 'nothing_to_change',
    });
  if (!actor.addOns)
    throw new McpToolError('Levuche can’t reach buying from here.', {
      code: 'not_now',
    });
  let offer;
  try {
    offer = addOnOffer(
      (await actor.addOns.list(site.workspaceId)).offers ?? [],
      feature,
      access
    );
  } catch {
    offer = null;
  }
  if (!offer?.purchasable)
    throw new McpToolError(whyNotForSale(offer, feature), {
      code: 'not_now',
    });
  return { site, offer, feature, pages: pages.length };
}

export const buySite: HeldAction = {
  tool: 'buy_site',
  group: 'billing',
  title: 'Ask the creator to buy a page',
  description:
    'Asks the creator to buy the site from Levuche, so it can go live. They see the price before they pay, and publish it afterwards. Only the site’s owner or an admin can do this.',
  details: 'A page that is bought already is published with publish_draft.',
  properties: { site_id: siteIdInput },
  required: ['site_id'],
  destructive: false,
  async prepare(actor, env, input) {
    const { site, offer, feature, pages } = await buyable(
      actor,
      env,
      input.site_id
    );
    const price = priceWords(offer);
    const what = feature === PAGES_FEATURE ? ` with its ${pages} pages` : '';
    return {
      workspaceId: site.workspaceId,
      args: { site_id: site.workspaceId },
      summary: `Buy ${address(site.handle)}${what} so it can go live${price ? `: ${price}` : ''}. You pay on the checkout page; nothing is charged until you do.`,
      basis: {
        paid: false,
        price,
        currency: offer.price?.currency ?? null,
        handle: site.handle,
        feature,
      },
    };
  },
  async run(actor, env, args) {
    // Only the creator, on the confirm page, ever starts a checkout.
    if (actor.via !== 'dashboard')
      throw new McpToolError(
        'The creator buys a page themselves, in Levuche.',
        {
          code: 'forbidden',
        }
      );
    openHere(env);
    const { site, offer, feature } = await buyable(actor, env, args.site_id);
    let next = '';
    try {
      const answer = await actor.addOns!.purchase(site.workspaceId, {
        offerSlug: offer.slug,
        currency: offer.price?.currency,
        successUrl: backTo(site.workspaceId, 'paid'),
        cancelUrl: backTo(site.workspaceId, 'not-paid'),
        metadata: { workspaceId: site.workspaceId, feature },
      });
      next =
        answer.kind === 'checkout'
          ? answer.url
          : answer.kind === 'payment_required'
            ? (answer.invoice.hosted_invoice_url ?? '')
            : backTo(site.workspaceId, 'paid');
    } catch (error) {
      console.error(
        'Buildbase did not start the checkout',
        JSON.stringify({
          workspaceId: site.workspaceId,
          offer: offer.slug,
          ...checkoutRefusal(error),
        })
      );
    }
    if (!/^https:\/\//.test(next))
      throw new McpToolError(
        'The checkout didn’t open. Try again from the Publish screen.',
        { code: 'not_now' }
      );
    return { checkout_started: true, checkout_url: next };
  },
};

export const buyTool = heldTool(buySite);

/** What a buy request keeps: never the checkout address. */
export function keptOutcome(outcome: Record<string, unknown>) {
  return Object.fromEntries(
    Object.entries(outcome).filter(([key]) => key !== 'checkout_url')
  );
}
