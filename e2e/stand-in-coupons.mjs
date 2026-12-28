// Sellers' discount codes in the stand-in Buildbase server (#263), used by
// e2e/stand-in-selling.mjs. The rules are Buildbase's own (its
// packages/shared/src/utils/commerce/coupons.ts and coupons.service.ts):
// a code is used once in the whole app, a percent is rounded down, and a
// use is held from the checkout until it's paid or left.
//
// Routes:
//
// - GET, POST /api/v1/public/workspaces/:id/coupons and GET, PATCH, DELETE
//   its /:couponId (workspaces.coupons.*): the workspace's own codes, as
//   CouponView, `limit` and `page` as Buildbase pages them. A code somebody
//   has is 409 COUPON_CODE_TAKEN, terms that can't be are 422 COUPON_INVALID.
// - POST /api/v1/public/cart/coupon { code, lines } with a credential
//   (cart.coupon.create): what a code takes off, or its `problem`.
import { createHash } from 'node:crypto';

const CODE = /^[A-Z0-9_-]{3,32}$/;
const TERMS = new Set([
  'percentBps',
  'amount',
  'currency',
  'duration',
  'durationPeriods',
  'maxRedemptions',
  'perBuyerOnce',
  'startsAt',
  'endsAt',
  'minSubtotal',
  'itemIds',
  'active',
  'note',
  'affiliateId',
  'automatic',
  'ownersOf',
  'retention',
]);
const MESSAGES = {
  coupon_unknown: 'That code is not one we know.',
  coupon_inactive: 'That code cannot be used.',
  coupon_not_started: 'That code cannot be used yet.',
  coupon_expired: 'That code has ended.',
  coupon_used_up: 'That code has been used up.',
  coupon_used_by_you: 'You have used that code already.',
  coupon_not_these_items: 'That code is not for these items.',
  coupon_currency: 'That code is for another currency.',
  coupon_min_subtotal: 'That code needs a larger order.',
};

/**
 * @param {{
 *   now: () => Date,
 *   refusal: (status: number, code: string, message: string, problems?: unknown[]) => { status: number, body: any },
 *   invalid: (path: string, message: string) => { status: number, body: any },
 *   itemOf: (id: string) => { workspaceId: string, item: any } | undefined,
 *   sellerId: (workspaceId: string) => string,
 * }} given
 */
export function createCoupons({ now, refusal, invalid, itemOf, sellerId }) {
  /** @type {Map<string, { workspaceId: string, view: any, uses: Map<string, { email: string, paid: boolean }> }>} */
  const coupons = new Map();
  const iso = () => now().toISOString();

  /** Why terms can't be saved, as Buildbase answers it, or null. */
  function wrong(workspaceId, terms) {
    const bad = (path, message) =>
      refusal(422, 'COUPON_INVALID', message, [{ path, message }]);
    const whole = (value, least, most) =>
      Number.isInteger(value) && value >= least && value <= most;
    if (terms.kind === 'percent' && !whole(terms.percentBps, 1, 10000))
      return bad('percentBps', 'A percent off is from 0.01% to 100%.');
    if (terms.kind === 'amount' && !whole(terms.amount, 1, 99_999_999))
      return bad('amount', 'An amount off is more than 0.');
    if (terms.kind === 'amount' && !terms.currency)
      return bad('currency', 'An amount off names its currency.');
    if (terms.startsAt && terms.endsAt && terms.endsAt <= terms.startsAt)
      return bad('endsAt', 'The end is after the start.');
    for (const id of terms.itemIds)
      if (itemOf(id)?.workspaceId !== workspaceId)
        return bad('itemIds', 'A coupon can only name your own items.');
    return null;
  }

  /** What a code takes off these lines for this buyer, or its problem. */
  function evaluate(code, lines, email) {
    const kept = coupons.get(String(code).trim().toUpperCase());
    if (!kept) return { problem: 'coupon_unknown' };
    const { view, uses } = kept;
    const at = now().getTime();
    if (!view.active) return { problem: 'coupon_inactive' };
    if (view.startsAt && Date.parse(view.startsAt) > at)
      return { problem: 'coupon_not_started' };
    if (view.endsAt && Date.parse(view.endsAt) <= at)
      return { problem: 'coupon_expired' };
    if (view.maxRedemptions !== null && view.redeemed >= view.maxRedemptions)
      return { problem: 'coupon_used_up' };
    if (
      view.perBuyerOnce &&
      email &&
      [...uses.values()].some((one) => one.email === email)
    )
      return { problem: 'coupon_used_by_you' };
    const fits = lines.map(
      (line) =>
        line.workspaceId === kept.workspaceId &&
        (!view.itemIds.length || view.itemIds.includes(line.itemId))
    );
    if (!fits.some(Boolean)) return { problem: 'coupon_not_these_items' };
    if (
      view.currency &&
      lines.some((line, i) => fits[i] && line.currency !== view.currency)
    )
      return { problem: 'coupon_currency' };
    const base = lines.reduce(
      (all, line, i) => all + (fits[i] ? line.subtotal : 0),
      0
    );
    if (view.minSubtotal && base < view.minSubtotal)
      return { problem: 'coupon_min_subtotal' };
    const off = lines.map((line, i) =>
      !fits[i]
        ? 0
        : view.kind === 'percent'
          ? Math.floor((line.subtotal * view.percentBps) / 10000)
          : Math.floor((Math.min(view.amount, base) * line.subtotal) / base)
    );
    return {
      kept,
      lines: off,
      discount: off.reduce((all, one) => all + one, 0),
    };
  }

  /** A line as sold: the item's own price, whatever the request says. */
  function priced({ itemId, variantId, priceId, quantity = 1, amount }) {
    const entry = itemOf(itemId);
    const variant =
      entry?.item.variants.find((one) => one.id === variantId) ??
      entry?.item.variants[0];
    const price =
      variant?.prices.find((one) => one.id === priceId) ?? variant?.prices[0];
    return entry && price
      ? {
          itemId,
          workspaceId: entry.workspaceId,
          currency: price.currency,
          subtotal: (price.amount ?? amount ?? 0) * quantity,
        }
      : null;
  }

  return {
    /**
     * A checkout's code: refused, or held on the order until it's paid or
     * left. Changes the order's own amounts.
     */
    hold(code, order, workspaceId, email) {
      const [line] = order.lines;
      const buyer = email.trim().toLowerCase();
      const found = evaluate(
        code,
        [
          {
            itemId: line.itemId,
            workspaceId,
            currency: order.currency,
            subtotal: line.subtotal,
          },
        ],
        buyer
      );
      if (found.problem)
        return refusal(422, 'CHECKOUT_REFUSED', MESSAGES[found.problem], [
          {
            path: 'couponCode',
            code: found.problem,
            message: MESSAGES[found.problem],
          },
        ]);
      const { view, uses } = found.kept;
      view.redeemed += 1;
      uses.set(order._id, { email: buyer, paid: false });
      order.coupon = {
        id: view._id,
        code: view.code,
        discount: found.discount,
      };
      order.discount = found.discount;
      order.total -= found.discount;
      line.discount = found.discount;
      line.total -= found.discount;
      return null;
    },
    /** The checkout ended: its use is kept once paid, else given back. */
    ended(order, paid) {
      const kept = order.coupon && coupons.get(order.coupon.code);
      const use = kept?.uses.get(order._id);
      if (!use || use.paid) return;
      if (paid) use.paid = true;
      else {
        kept.uses.delete(order._id);
        kept.view.redeemed -= 1;
      }
    },
    async route(method, path, { headers, query, read, member, manager }) {
      if (method === 'POST' && path === '/api/v1/public/cart/coupon') {
        if (!headers['x-session-id'] && !headers.authorization)
          return { status: 401, body: { message: 'Unauthorized' } };
        const { code, lines, ...rest } = await read();
        if (Object.keys(rest).length || !Array.isArray(lines) || !lines.length)
          return invalid('lines', 'lines is required');
        const sold = lines.map(priced);
        if (sold.some((one) => !one))
          return refusal(404, 'ITEM_NOT_FOUND', 'No such item');
        const found = evaluate(code, sold, null);
        const body = found.problem
          ? {
              problem: found.problem,
              message: MESSAGES[found.problem],
              discount: 0,
              currency: null,
              lines: [],
            }
          : {
              problem: null,
              message: null,
              discount: found.discount,
              currency: sold[0].currency,
              lines: found.lines.flatMap((discount, index) =>
                discount ? [{ index, discount }] : []
              ),
            };
        return {
          status: 200,
          body: { code: String(code).trim().toUpperCase(), ...body },
        };
      }
      const at =
        /^\/api\/v1\/public\/workspaces\/([^/]+)\/coupons(?:\/([a-f0-9]{24}))?$/.exec(
          path
        );
      if (!at) return undefined;
      const [, workspaceId, id] = at;
      const no = (method === 'GET' ? member : manager)?.(workspaceId);
      if (no) return no;
      const mine = [...coupons.values()].filter(
        (one) => one.workspaceId === workspaceId
      );
      if (!id) {
        if (method === 'GET') {
          const limit = Number(query.get('limit') ?? 20);
          const page = Number(query.get('page') ?? 1);
          const docs = mine.map((one) => one.view).reverse();
          return {
            status: 200,
            body: {
              docs: docs.slice((page - 1) * limit, page * limit),
              totalDocs: docs.length,
              page,
              totalPages: Math.max(1, Math.ceil(docs.length / limit)),
              hasNextPage: page * limit < docs.length,
            },
          };
        }
        if (method !== 'POST') return undefined;
        const { code: typed, kind, ...terms } = await read();
        for (const key of Object.keys(terms))
          if (!TERMS.has(key)) return invalid(key, `${key} is not allowed`);
        const code = String(typed ?? '')
          .trim()
          .toUpperCase();
        if (!CODE.test(code))
          return refusal(422, 'COUPON_INVALID', 'That code cannot be used', [
            { path: 'code', message: 'A code is 3 to 32 letters or digits.' },
          ]);
        const view = {
          _id: createHash('sha256')
            .update(`coupon:${code}:${iso()}:${coupons.size}`)
            .digest('hex')
            .slice(0, 24),
          code,
          owner: { type: 'seller', sellerId: sellerId(workspaceId) },
          kind,
          percentBps: null,
          amount: null,
          currency: null,
          duration: 'once',
          durationPeriods: null,
          maxRedemptions: null,
          perBuyerOnce: false,
          startsAt: null,
          endsAt: null,
          minSubtotal: null,
          itemIds: [],
          active: true,
          note: null,
          redeemed: 0,
          affiliateId: null,
          automatic: false,
          ownersOf: [],
          retention: false,
          ...terms,
          createdAt: iso(),
          updatedAt: iso(),
        };
        const refused = wrong(workspaceId, view);
        if (refused) return refused;
        if (coupons.has(code))
          return refusal(
            409,
            'COUPON_CODE_TAKEN',
            'Another coupon already has that code.'
          );
        coupons.set(code, { workspaceId, view, uses: new Map() });
        return { status: 201, body: view };
      }
      const kept = mine.find((one) => one.view._id === id);
      if (!kept) return refusal(404, 'COUPON_NOT_FOUND', 'No such coupon');
      if (method === 'GET') return { status: 200, body: kept.view };
      if (method === 'DELETE') {
        coupons.delete(kept.view.code);
        return { status: 200, body: { success: true } };
      }
      if (method !== 'PATCH') return undefined;
      const terms = await read();
      for (const key of Object.keys(terms))
        if (!TERMS.has(key)) return invalid(key, `${key} is not allowed`);
      const next = { ...kept.view, ...terms, updatedAt: iso() };
      const refused = wrong(workspaceId, next);
      if (refused) return refused;
      kept.view = next;
      return { status: 200, body: next };
    },
  };
}
