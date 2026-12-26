// Buying a page or a section pack for it (docs/AGENTS.md, "Ask or Allow",
// permission sites:billing; packs #196). It never happens without the creator: the billing group always asks, the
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
import {
  isPack,
  type Pack,
  PACK_NAMES,
  packFeature,
  packPrice,
  PACKS,
  packsPath,
} from '../packs.ts';
import { packSections } from '../section-menu.ts';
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
    'Asks the creator to buy the page, so it can go live. It always waits for them: they look it over and pay on the checkout page themselves, in Levuche. Only the owner or an admin of the page can buy it.',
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
      basis: { paid: false, price, handle: site.handle, feature },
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

/** The page and the pack's add-on, checked for buying, with its price. */
async function packBuyable(
  actor: Actor,
  env: ActionEnv,
  input: Record<string, unknown>
) {
  if (!isPack(input.pack))
    throw new McpToolError(`pack is one of ${PACKS.join(', ')}.`, {
      code: 'invalid_arguments',
    });
  const pack: Pack = input.pack;
  const name = PACK_NAMES[pack];
  const access = await actorSite(actor, env.db, input.site_id, {
    allow: 'buy',
  });
  const { site } = access;
  // Fail closed: what the page owns must be known before selling it more.
  if (!access.packs.known)
    throw new McpToolError(
      'Levuche can’t check this page’s section packs right now. Try again in a moment.',
      { code: 'not_now' }
    );
  if (access.packs.owned.has(pack))
    throw new McpToolError(`This page already has the ${name}.`, {
      code: 'nothing_to_change',
    });
  // Every section in it is free for now: never charge for that.
  if (!packSections(pack).length)
    throw new McpToolError(
      `Every section in the ${name} is free for now, so there’s nothing to buy.`,
      { code: 'nothing_to_change' }
    );
  if (!actor.addOns)
    throw new McpToolError('Levuche can’t reach buying from here.', {
      code: 'not_now',
    });
  let offer;
  try {
    offer = addOnOffer(
      (await actor.addOns.list(site.workspaceId)).offers ?? [],
      packFeature(pack)
    );
  } catch {
    offer = null;
  }
  const price = offer ? packPrice(offer) : null;
  if (!offer?.purchasable || !price)
    throw new McpToolError(`The ${name} isn’t on sale right now.`, {
      code: 'not_now',
    });
  return { site, offer, pack, name, price };
}

/**
 * Asking the creator to buy a section pack for one page (#196): the same
 * rules as buySite. The offer is found by the feature it grants
 * (`pack-<name>`), its price read from it, and the checkout comes back to
 * Settings > Section packs.
 */
export const buySectionPack: HeldAction = {
  tool: 'buy_section_pack',
  group: 'billing',
  title: 'Ask the creator to buy a section pack',
  description:
    'Asks the creator to buy a section pack (growth, media, feeds or developer) for one page, so its sections can go live there. It always waits for them: they look it over and pay on the checkout page themselves, in Levuche. Only the owner or an admin of the page can buy it, and only a pack the page doesn’t have.',
  properties: {
    site_id: siteIdInput,
    pack: {
      type: 'string',
      enum: [...PACKS],
      description: 'The section pack: growth, media, feeds or developer.',
    },
  },
  required: ['site_id', 'pack'],
  destructive: false,
  async prepare(actor, env, input) {
    const { site, pack, name, price } = await packBuyable(actor, env, input);
    return {
      workspaceId: site.workspaceId,
      args: { site_id: site.workspaceId, pack },
      summary: `Buy the ${name} for ${address(site.handle)}: ${price} for this page. You pay on the checkout page; nothing is charged until you do.`,
      basis: { owned: false, price, handle: site.handle },
    };
  },
  async run(actor, env, args) {
    // Only the creator, on the confirm page, ever starts a checkout.
    if (actor.via !== 'dashboard')
      throw new McpToolError(
        'The creator buys a section pack themselves, in Levuche.',
        { code: 'forbidden' }
      );
    openHere(env);
    const { site, offer, pack } = await packBuyable(actor, env, args);
    const back = (outcome: string) =>
      `${appUrl}${packsPath(site.workspaceId, outcome, pack)}`;
    let next = '';
    try {
      const answer = await actor.addOns!.purchase(site.workspaceId, {
        offerSlug: offer.slug,
        currency: offer.price?.currency,
        successUrl: back('paid'),
        cancelUrl: back('not-paid'),
        metadata: { workspaceId: site.workspaceId, feature: packFeature(pack) },
      });
      next =
        answer.kind === 'checkout'
          ? answer.url
          : answer.kind === 'payment_required'
            ? (answer.invoice.hosted_invoice_url ?? '')
            : back('paid');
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
    // The same test as Settings > Section packs (buyAddOn): Buildbase's
    // checkout is https; the test stand-in's is http://localhost.
    if (!/^https?:\/\//.test(next))
      throw new McpToolError(
        'The checkout didn’t open. Try again from Settings, under Section packs.',
        { code: 'not_now' }
      );
    return { checkout_started: true, pack, checkout_url: next };
  },
};

export const buyPackTool = heldTool(buySectionPack);

/** What a buy request keeps: never the checkout address. */
export function keptOutcome(outcome: Record<string, unknown>) {
  return Object.fromEntries(
    Object.entries(outcome).filter(([key]) => key !== 'checkout_url')
  );
}
