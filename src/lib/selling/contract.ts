/**
 * Buildbase's published API contract for the selling routes the app and
 * the levuche.page Worker call, transcribed from its OpenAPI documents (the
 * public API, /api/v1/openapi.json, and the org API,
 * /api/v1/openapi/org-api.json) for the stand-in's contract test (#185).
 *
 * Only what the contract publishes is checked. Where it says an answer's
 * shape is "not described yet", the schema here holds only what the
 * operation's description promises, and is marked as such: the recorded dev
 * answers (fixtures/, after phase 0) are what pin those down.
 *
 * When Buildbase changes a contract, change it here first, then the
 * stand-in (e2e/stand-in-selling.mjs), and the test shows what moved.
 */
import type { Schema } from './schema-check.ts';

const string: Schema = { type: 'string' };
const integer: Schema = { type: 'integer' };
const stringOrNull: Schema = { type: ['string', 'null'] };
const id24: Schema = { type: 'string', pattern: '^[a-f0-9]{24}$' };

/**
 * A refusal from the selling routes: `{ error, message, code }`, with one
 * of the codes the operation names for that status.
 */
export const commerceRefusal = (...codes: string[]): Schema => ({
  type: 'object',
  required: ['error', 'message', 'code'],
  properties: {
    error: { type: 'boolean', const: true },
    message: string,
    code: { type: 'string', enum: codes },
    problems: {
      type: 'array',
      items: {
        type: 'object',
        required: ['path', 'code', 'message'],
        properties: { path: string, code: string, message: string },
      },
    },
  },
});

/** A body that failed Buildbase's validate(). */
export const validationRefusal: Schema = {
  type: 'object',
  required: ['message'],
  properties: {
    error: { type: 'boolean', const: true },
    success: { type: 'boolean', const: false },
    path: string,
    message: string,
  },
};

/** "An id in the path names nothing in this org" (org API). */
export const orgNotFound: Schema = {
  type: 'object',
  required: ['message'],
  properties: { success: { type: 'boolean', const: false }, message: string },
};

const sellerRef: Schema = {
  type: 'object',
  required: ['id', 'subject', 'displayName'],
  properties: {
    id: stringOrNull,
    subject: {
      type: 'object',
      required: ['type', 'id'],
      properties: {
        type: { type: 'string', enum: ['user', 'workspace', 'org'] },
        id: string,
      },
    },
    displayName: string,
  },
};

const price: Schema = {
  type: 'object',
  required: ['id', 'currency', 'mode'],
  properties: {
    id: string,
    currency: string,
    mode: { type: 'string', enum: ['fixed', 'free', 'pwyw'] },
    amount: integer,
    compareAtAmount: integer,
    minimum: integer,
    suggested: integer,
    maximum: integer,
    retired: { type: 'boolean', const: false },
  },
};

/** items.get, 200: an item as a buyer sees it. */
export const item: Schema = {
  type: 'object',
  required: [
    '_id',
    'title',
    'slug',
    'variants',
    'data',
    'typeKey',
    'typeVersion',
    'seller',
    'status',
    'publishedAt',
    'updatedAt',
    'benefits',
    'restricted',
  ],
  properties: {
    _id: string,
    title: string,
    slug: string,
    summary: string,
    description: string,
    media: { type: 'array', items: string },
    ctaText: string,
    variants: {
      type: 'array',
      items: {
        type: 'object',
        required: ['id', 'prices', 'stock', 'data'],
        properties: {
          id: string,
          label: string,
          rank: integer,
          prices: { type: 'array', items: price },
          stock: {
            type: 'object',
            required: ['mode'],
            properties: {
              mode: { type: 'string', enum: ['none', 'single', 'counted'] },
              available: integer,
              perBuyerLimit: integer,
            },
          },
          benefitIds: { type: 'array', items: string },
          data: { type: 'object' },
        },
      },
    },
    data: { type: 'object' },
    typeKey: string,
    typeVersion: integer,
    seller: sellerRef,
    status: { type: 'string', enum: ['published', 'unlisted'] },
    publishedAt: stringOrNull,
    updatedAt: string,
    benefits: {
      type: 'array',
      items: {
        type: 'object',
        required: ['id', 'kind'],
        properties: {
          id: string,
          kind: {
            type: 'string',
            enum: [
              'file',
              'link',
              'message',
              'license_key',
              'access',
              'manual',
              'webhook_only',
              'transfer',
              'item',
            ],
          },
          title: string,
        },
      },
    },
    restricted: { type: 'boolean' },
  },
};

const orderLine: Schema = {
  type: 'object',
  required: [
    'lineKey',
    'itemId',
    'itemTitle',
    'typeKey',
    'typeVersion',
    'variantId',
    'variantLabel',
    'priceId',
    'priceMode',
    'unitAmount',
    'quantity',
    'subtotal',
    'discount',
    'tax',
    'total',
    'fulfilment',
    'refunded',
    'fulfilledAt',
    'fulfilmentNote',
  ],
  properties: {
    lineKey: string,
    itemId: string,
    itemTitle: string,
    typeKey: string,
    typeVersion: integer,
    variantId: string,
    variantLabel: stringOrNull,
    priceId: string,
    priceMode: { type: 'string', enum: ['fixed', 'free', 'pwyw'] },
    unitAmount: integer,
    quantity: integer,
    subtotal: integer,
    discount: integer,
    tax: integer,
    total: integer,
    fulfilment: {
      type: 'string',
      enum: ['not_required', 'due', 'in_progress', 'fulfilled', 'returned'],
    },
    refunded: integer,
    fulfilledAt: stringOrNull,
    fulfilmentNote: stringOrNull,
  },
};

/**
 * An order, as items.checkout.create (the signed-in checkout) publishes it.
 * The guest checkout's answer is not described yet; its order is taken to
 * be the same except the buyer, who is a guest with no user id. A recorded
 * dev answer settles that after phase 0.
 */
export const order: Schema = {
  type: 'object',
  required: [
    '_id',
    'checkout',
    'paymentStatus',
    'buyer',
    'seller',
    'shape',
    'currency',
    'subtotal',
    'discount',
    'tax',
    'total',
    'coupon',
    'lines',
    'refunded',
    'refunds',
    'dispute',
    'expiresAt',
    'paidAt',
    'subscriptionId',
    'cartId',
    'createdAt',
    'updatedAt',
  ],
  properties: {
    _id: id24,
    checkout: { type: 'string', enum: ['open', 'complete', 'expired'] },
    paymentStatus: {
      type: 'string',
      enum: [
        'unpaid',
        'partially_paid',
        'paid',
        'partially_refunded',
        'refunded',
      ],
    },
    // Not described yet for a guest (see above).
    buyer: {
      type: 'object',
      required: ['type', 'id', 'email', 'name'],
      properties: {
        type: string,
        id: stringOrNull,
        email: stringOrNull,
        name: stringOrNull,
      },
    },
    seller: {
      ...sellerRef,
      properties: { ...sellerRef.properties, id: string },
    },
    shape: { type: 'string', enum: ['storefront', 'marketplace'] },
    currency: string,
    subtotal: integer,
    discount: integer,
    tax: integer,
    total: integer,
    coupon: { type: ['object', 'null'] },
    lines: { type: 'array', items: orderLine },
    refunded: integer,
    refunds: { type: 'array' },
    dispute: { type: 'null' },
    expiresAt: stringOrNull,
    paidAt: stringOrNull,
    subscriptionId: stringOrNull,
    cartId: stringOrNull,
    createdAt: string,
    updatedAt: string,
  },
};

/**
 * storefront.items.checkout.create, 200. Not described yet; the
 * description promises `order`, `url` (null for a free claim) and `token`.
 */
export const guestCheckout: Schema = {
  type: 'object',
  required: ['order', 'url', 'token'],
  properties: { order, url: stringOrNull, token: string },
};

/**
 * The guest order read back by its token, 200. Not described yet; the
 * description promises the order with its `holdings` and `subscription`.
 */
export const guestOrder: Schema = {
  ...order,
  required: [...(order.required ?? []), 'holdings', 'subscription'],
  properties: {
    ...order.properties,
    holdings: { type: 'array' },
    subscription: { type: ['object', 'null'] },
  },
};

/**
 * workspaces.selling.list, 200. Not described yet; the description promises
 * `seller` (null before the workspace starts selling) and `selling`.
 * A seller's status is one of the statuses seller.status_changed names.
 */
export const workspaceSelling: Schema = {
  type: 'object',
  required: ['seller', 'selling'],
  properties: {
    seller: {
      type: ['object', 'null'],
      properties: {
        status: {
          type: 'string',
          enum: [
            'action_needed',
            'active',
            'awaiting_approval',
            'closed',
            'disconnected',
            'in_review',
            'onboarding',
            'paused',
            'pending',
            'rejected',
            'restricted',
            'unsupported',
          ],
        },
      },
    },
    selling: { type: 'object' },
  },
};

/**
 * marketplace.sellers.pause.create, 200. Not described yet; the
 * description promises the seller with its history.
 */
export const pausedSeller: Schema = {
  type: 'object',
  required: ['history'],
  properties: {
    status: { type: 'string', const: 'paused' },
    history: { type: 'array' },
  },
};

/**
 * workspaces.items.list, 200: one page of the workspace's own items. The
 * contract describes the page; each item in `docs` is "not described yet",
 * so it's held to what the app reads (the item's shape as items.get gives
 * it, with any status a seller sees).
 */
export const workspaceItems: Schema = {
  type: 'object',
  required: ['docs', 'page', 'limit', 'hasNextPage'],
  properties: {
    docs: {
      type: 'array',
      items: {
        ...item,
        properties: {
          ...(item.properties ?? {}),
          status: {
            type: 'string',
            enum: [
              'draft',
              'pending_review',
              'published',
              'unlisted',
              'archived',
              'rejected',
            ],
          },
        },
      },
    },
    counts: {
      type: 'object',
      properties: Object.fromEntries(
        [
          'archived',
          'draft',
          'pending_review',
          'published',
          'rejected',
          'unlisted',
        ].map((status) => [status, integer])
      ),
    },
    hasNextPage: { type: 'boolean' },
    hasPrevPage: { type: 'boolean' },
    limit: integer,
    page: integer,
    pagingCounter: integer,
    totalDocs: integer,
    totalPages: integer,
  },
};

/** Each operation the stand-in answers, by Buildbase's operationId. */
export const OPERATIONS = {
  'items.get': {
    path: 'GET /api/v1/public/items/{id}',
    answers: {
      200: item,
      400: validationRefusal,
      404: commerceRefusal('ITEM_NOT_FOUND'),
      503: commerceRefusal('SELLING_UNAVAILABLE'),
    },
  },
  'storefront.items.checkout.create': {
    path: 'POST /api/v1/guest/{orgId}/items/{id}/checkout',
    answers: {
      200: guestCheckout,
      400: validationRefusal,
      404: commerceRefusal('ITEM_NOT_FOUND'),
      409: commerceRefusal('OUT_OF_STOCK', 'SELLER_CANNOT_SELL'),
      422: commerceRefusal('CHECKOUT_REFUSED'),
      429: commerceRefusal('GUEST_CHECKOUT_LIMITED'),
      503: commerceRefusal('SELLING_UNAVAILABLE'),
    },
  },
  'storefront.orders.get': {
    path: 'GET /api/v1/guest/{orgId}/orders/{id}',
    answers: {
      200: guestOrder,
      400: validationRefusal,
      404: commerceRefusal('ORDER_NOT_FOUND'),
      503: commerceRefusal('SELLING_UNAVAILABLE'),
    },
  },
  'workspaces.items.list': {
    path: 'GET /api/v1/public/workspaces/{workspaceId}/items',
    answers: { 200: workspaceItems, 400: validationRefusal },
  },
  'workspaces.selling.list': {
    path: 'GET /api/v1/public/workspaces/{workspaceId}/selling',
    answers: { 200: workspaceSelling },
  },
  'marketplace.sellers.pause.create': {
    path: 'POST /api/marketplace/sellers/{id}/pause',
    answers: {
      200: pausedSeller,
      400: validationRefusal,
      404: commerceRefusal('SELLER_NOT_FOUND'),
      409: commerceRefusal('SELLER_STATE_CONFLICT'),
    },
  },
} as const satisfies Record<
  string,
  { path: string; answers: Partial<Record<number, Schema>> }
>;

export type OperationId = keyof typeof OPERATIONS;
