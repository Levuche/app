// Memberships in the stand-in Buildbase server (#346), used by
// e2e/stand-in-selling.mjs. The shapes are Buildbase's own (its
// subscriptions.service.ts itemSubscriptionView and subscription-changes):
// a subscription belongs to the order that bought it, starts when that is
// paid, and is changed with the org key or, for its seller, as a member.
//
// Routes:
//
// - GET /api/v1/public/workspaces/:id/sales/subscriptions, newest first, and
//   POST its /:id/cancel { mode }: the seller's, as its member.
// - GET /api/v1/server/commerce/subscriptions?status=&itemId=, every one sold
// - GET /api/v1/server/commerce/subscriptions/:id and POST its /cancel
//   { mode }, /resume and /change { variantId }, with GET /change-preview:
//   with the org key.
// - POST /e2e/membership { orderId, ...fields }: changes how a membership
//   stands (status, currentPeriodEnd and the rest), as a renewal or a
//   refused card does.
import { createHash } from 'node:crypto';

const DAY = 86_400_000;
const LIVE = new Set(['trialing', 'active', 'past_due']);

/** A membership item's variants, from { trialDays?, tiers }. */
export function membershipVariants({ trialDays = 0, tiers }, currency, price) {
  return tiers.flatMap((tier, at) =>
    ['month', 'year'].flatMap((period) =>
      tier[period]
        ? [
            {
              id: `tier-${at + 1}-${period}`,
              label: `${tier.name}, ${period === 'month' ? 'Monthly' : 'Yearly'}`,
              optionValues: { tier: `t${at + 1}`, period },
              ...(tier.perks ? { terms: tier.perks.join('\n') } : {}),
              prices: [
                {
                  ...price(tier[period], currency),
                  recurring: {
                    interval: period,
                    intervalCount: 1,
                    ...(trialDays ? { trialDays } : {}),
                  },
                },
              ],
              stock: { mode: 'none' },
              data: {},
            },
          ]
        : []
    )
  );
}

/** The item's two option axes. */
export const membershipOptions = ({ tiers }) => [
  {
    id: 'tier',
    name: 'Tier',
    values: tiers.map(({ name }, at) => ({ id: `t${at + 1}`, label: name })),
  },
  {
    id: 'period',
    name: 'Period',
    values: [
      { id: 'month', label: 'Monthly' },
      { id: 'year', label: 'Yearly' },
    ],
  },
];

/**
 * @param {{
 *   now: () => Date,
 *   apiToken: string,
 *   refusal: (status: number, code: string, message: string) => { status: number, body: any },
 *   itemOf: (id: string) => { workspaceId: string, item: any } | undefined,
 * }} given
 */
export function createMemberships({ now, apiToken, refusal, itemOf }) {
  /** @type {Map<string, any>} By the order that bought it. */
  const subs = new Map();
  const iso = (at = now().getTime()) => new Date(at).toISOString();
  const byId = (id) => [...subs.values()].find((one) => one._id === id);
  const variantOf = (sub, id = sub.variantId) =>
    itemOf(sub.itemId)?.item.variants.find((one) => one.id === id);
  const length = (interval) => (interval === 'year' ? 365 : 30) * DAY;

  /** The subscription as Buildbase answers it. */
  const view = (sub) => ({
    ...sub,
    amount: sub.unitAmount * sub.quantity,
    nextPeriodAmount: sub.unitAmount * sub.quantity,
    endsAt: sub.cancelAtPeriodEnd ? sub.currentPeriodEnd : null,
  });

  /** A checkout of a price that renews: nothing runs until it's paid. */
  function open(order, chosen, { skipTrial = false } = {}) {
    if (!chosen.recurring) return;
    const [line] = order.lines;
    const { trialDays, ...recurring } = chosen.recurring;
    const id = createHash('sha256')
      .update(`subscription:${order._id}`)
      .digest('hex')
      .slice(0, 24);
    order.subscriptionId = id;
    subs.set(order._id, {
      _id: id,
      status: 'incomplete',
      orderId: order._id,
      lineKey: line.lineKey,
      buyer: order.buyer,
      seller: order.seller,
      itemId: line.itemId,
      itemTitle: line.itemTitle,
      variantId: line.variantId,
      variantLabel: line.variantLabel,
      priceId: line.priceId,
      recurring: {
        ...recurring,
        ...(trialDays && !skipTrial ? { trialDays } : {}),
      },
      currency: chosen.currency,
      unitAmount: chosen.amount,
      quantity: 1,
      currentPeriodStart: null,
      currentPeriodEnd: null,
      trialEnd: null,
      cancelAtPeriodEnd: false,
      canceledAt: null,
      canceledBy: null,
      endedAt: null,
      endReason: null,
      renewals: 0,
      latestInvoiceUrl: null,
      pendingChange: null,
      createdAt: iso(),
      updatedAt: iso(),
    });
  }

  /** Its order was paid, or left. */
  function ended(order, paid) {
    const sub = subs.get(order._id);
    if (!sub || sub.status !== 'incomplete') return;
    if (!paid) {
      subs.delete(order._id);
      return;
    }
    const { trialDays, interval } = sub.recurring;
    const from = now().getTime();
    const until = iso(from + (trialDays ? trialDays * DAY : length(interval)));
    Object.assign(sub, {
      status: trialDays ? 'trialing' : 'active',
      currentPeriodStart: iso(from),
      currentPeriodEnd: until,
      trialEnd: trialDays ? until : null,
    });
  }

  function cancel(sub, mode = 'at_period_end', by = 'app') {
    if (!LIVE.has(sub.status) || (sub.cancelAtPeriodEnd && mode !== 'now'))
      return refusal(409, 'SUBSCRIPTION_REFUSED', 'Already cancelled');
    Object.assign(
      sub,
      { canceledAt: iso(), canceledBy: by },
      mode === 'now'
        ? { status: 'ended', endedAt: iso(), endReason: 'canceled' }
        : { cancelAtPeriodEnd: true }
    );
    return { status: 200, body: view(sub) };
  }

  /** What a move to another tier costs, and when it starts. */
  function preview(sub, variantId) {
    const to = variantOf(sub, variantId)?.prices[0];
    if (!to || to.recurring?.interval !== sub.recurring.interval) return null;
    const up = to.amount > sub.unitAmount;
    return {
      to: {
        variantId,
        priceId: to.id,
        amount: to.amount,
        currency: to.currency,
      },
      direction: up ? 'upgrade' : 'downgrade',
      currency: to.currency,
      dueNow: up && sub.status === 'active' ? to.amount - sub.unitAmount : 0,
      effectiveAt: up ? null : sub.currentPeriodEnd,
    };
  }

  /** @returns {Promise<{ status: number, body: any } | undefined>} */
  async function route(
    method,
    path,
    { headers = {}, query, read, member, manager }
  ) {
    if (path === '/e2e/membership' && method === 'POST') {
      const { orderId, ...fields } = await read();
      const sub = subs.get(orderId);
      if (!sub) return { status: 404, body: { message: 'No membership' } };
      Object.assign(sub, fields, { updatedAt: iso() });
      return { status: 200, body: view(sub) };
    }

    const [, workspaceId, soldId] =
      path.match(
        /^\/api\/v1\/public\/workspaces\/([^/]+)\/sales\/subscriptions(?:\/([a-f0-9]{24})\/cancel)?$/
      ) ?? [];
    if (workspaceId) {
      const refused = (soldId ? (manager ?? member) : member)?.(workspaceId);
      if (refused) return refused;
      const sold = [...subs.values()]
        .filter(
          (one) =>
            one.seller.subject.id === workspaceId && one.status !== 'incomplete'
        )
        .reverse();
      if (soldId) {
        const sub = sold.find((one) => one._id === soldId);
        if (!sub)
          return refusal(404, 'SUBSCRIPTION_NOT_FOUND', 'No such membership');
        return method === 'POST'
          ? cancel(sub, (await read())?.mode, 'seller')
          : undefined;
      }
      if (method !== 'GET') return undefined;
      const [page, limit] = ['page', 'limit'].map((name, n) =>
        Number(query.get(name) ?? [1, 20][n])
      );
      return {
        status: 200,
        body: {
          docs: sold.slice((page - 1) * limit, page * limit).map(view),
          totalDocs: sold.length,
          page,
          limit,
          hasNextPage: sold.length > page * limit,
        },
      };
    }

    if (path === '/api/v1/server/commerce/subscriptions' && method === 'GET') {
      if (headers.authorization !== `Bearer ${apiToken}`)
        return { status: 401, body: 'Unauthorized' };
      const [status, itemId] = ['status', 'itemId'].map((name) =>
        query.get(name)
      );
      const page = Number(query.get('page') ?? 1);
      const limit = Number(query.get('limit') ?? 20);
      const found = [...subs.values()].filter(
        (one) =>
          (!status || one.status === status) &&
          (!itemId || one.itemId === itemId)
      );
      return {
        status: 200,
        body: {
          docs: found.slice((page - 1) * limit, page * limit).map(view),
          totalDocs: found.length,
          page,
          limit,
        },
      };
    }

    const [, id, act] =
      path.match(
        /^\/api\/v1\/server\/commerce\/subscriptions\/([a-f0-9]{24})(?:\/(cancel|resume|change|change-preview))?$/
      ) ?? [];
    if (!id) return undefined;
    if (headers.authorization !== `Bearer ${apiToken}`)
      return { status: 401, body: 'Unauthorized' };
    const sub = byId(id);
    if (!sub)
      return refusal(404, 'SUBSCRIPTION_NOT_FOUND', 'No such membership');
    if (method === 'GET' && !act) return { status: 200, body: view(sub) };
    if (method === 'GET' && act === 'change-preview') {
      const said = preview(sub, query.get('variantId'));
      return said
        ? { status: 200, body: said }
        : refusal(422, 'SUBSCRIPTION_REFUSED', 'Not another tier');
    }
    if (method !== 'POST') return undefined;
    const given = (await read()) ?? {};
    if (act === 'cancel') return cancel(sub, given.mode);
    if (act === 'resume') {
      if (!LIVE.has(sub.status) || !sub.cancelAtPeriodEnd)
        return refusal(409, 'SUBSCRIPTION_REFUSED', 'Nothing to take back');
      sub.cancelAtPeriodEnd = false;
      return { status: 200, body: view(sub) };
    }
    if (act === 'change') {
      // The tier it has takes back a move that waits.
      if (given.variantId === sub.variantId) {
        sub.pendingChange = null;
        return { status: 200, body: view(sub) };
      }
      const said = preview(sub, given.variantId);
      if (!said) return refusal(422, 'SUBSCRIPTION_REFUSED', 'Not a tier');
      if (said.direction === 'upgrade')
        Object.assign(sub, {
          variantId: said.to.variantId,
          variantLabel: variantOf(sub, said.to.variantId)?.label ?? null,
          priceId: said.to.priceId,
          unitAmount: said.to.amount,
        });
      else
        sub.pendingChange = {
          to: said.to,
          direction: said.direction,
          effectiveAt: said.effectiveAt,
          requestedAt: iso(),
        };
      return { status: 200, body: view(sub) };
    }
    return undefined;
  }

  return {
    open,
    ended,
    route,
    /** The order's membership, or null. */
    of: (orderId) => {
      const sub = subs.get(orderId);
      return sub ? view(sub) : null;
    },
    /** Whether it gives what it sells now. */
    live: (orderId) => LIVE.has(subs.get(orderId)?.status),
  };
}
