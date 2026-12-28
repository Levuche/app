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
    // Part now, the rest when the seller asks (docs: Items, Deposits).
    deposit: {
      type: 'object',
      required: ['percentBps'],
      properties: { percentBps: integer },
    },
    // Paid again each month or year, after free days if it has them.
    recurring: {
      type: 'object',
      required: ['interval'],
      properties: {
        interval: { type: 'string', enum: ['month', 'year'] },
        intervalCount: integer,
        trialDays: integer,
      },
    },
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
          // What a tier gives, in the seller's words.
          terms: string,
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
    // The seller's own questions, where the type takes them (#348). Guest
    // checkout has no field for the answers.
    questions: {
      type: 'array',
      items: {
        type: 'object',
        required: ['slug', 'type'],
        properties: {
          slug: { type: 'string', pattern: '^[a-z][a-z0-9_-]*$' },
          title: string,
          type: string,
          helpText: string,
          required: { type: 'boolean' },
          max: integer,
          options: {
            type: 'array',
            items: {
              type: 'object',
              required: ['value', 'label'],
              properties: { value: string, label: string },
            },
          },
        },
      },
    },
    /** An item booked by time (#369): its hours, zone and rules. */
    booking: {
      type: 'object',
      required: ['timeZone', 'slotMinutes', 'weekly'],
      properties: {
        timeZone: string,
        slotMinutes: integer,
        bufferMinutes: integer,
        bufferBeforeMinutes: integer,
        minNoticeMinutes: integer,
        maxDaysAhead: integer,
        seatsPerSlot: integer,
        weekly: { type: 'object' },
        exceptions: { type: 'array', items: { type: 'object' } },
        buyerCancel: { type: 'object' },
        buyerReschedule: { type: 'object' },
        reminders: { type: 'array', items: { type: 'object' } },
      },
    },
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
    // A line that books a time (#370) carries its booking.
    booking: {
      type: ['object', 'null'],
      required: ['bookingId', 'start', 'end', 'timeZone', 'status'],
      properties: {
        bookingId: id24,
        start: string,
        end: string,
        timeZone: string,
        status: {
          type: 'string',
          enum: ['held', 'confirmed', 'cancelled', 'expired'],
        },
      },
    },
  },
};

/**
 * A guest's booking (#371), as its buyer reads it (BuyerBookingView,
 * @buildbase/sdk 1.21). Not described yet; the description promises "the
 * confirmed or cancelled booking … with the actions open to them".
 */
export const guestBooking: Schema = {
  type: 'object',
  required: [
    '_id',
    'orderId',
    'itemId',
    'start',
    'end',
    'timeZone',
    'seats',
    'status',
    'rescheduled',
    'calendarUrl',
    'actions',
  ],
  properties: {
    _id: id24,
    orderId: id24,
    itemId: id24,
    start: string,
    end: string,
    timeZone: string,
    seats: integer,
    status: { type: 'string', enum: ['confirmed', 'cancelled'] },
    rescheduled: integer,
    calendarUrl: stringOrNull,
    actions: {
      type: 'object',
      required: ['cancel', 'reschedule', 'refund'],
      properties: {
        cancel: { type: 'boolean' },
        reschedule: { type: 'boolean' },
        refund: stringOrNull,
      },
    },
  },
};

/** What a guest's cancel did (BookingCancelView): the booking and refund. */
export const cancelledBooking: Schema = {
  type: 'object',
  required: ['booking', 'refund'],
  properties: {
    booking: guestBooking,
    refund: {
      type: ['object', 'null'],
      required: ['id', 'amount'],
      properties: { id: string, amount: integer },
    },
    refundFailed: { type: 'boolean' },
  },
};

/** items.slots.list, 200 (#370): an item's free times over the range read. */
export const itemSlots: Schema = {
  type: 'object',
  required: [
    'itemId',
    'variantId',
    'bookingSlots',
    'timeZone',
    'slotMinutes',
    'calendarId',
    'from',
    'to',
    'slots',
  ],
  properties: {
    itemId: string,
    variantId: stringOrNull,
    bookingSlots: integer,
    timeZone: string,
    slotMinutes: integer,
    calendarId: stringOrNull,
    from: string,
    to: string,
    slots: {
      type: 'array',
      items: {
        type: 'object',
        required: ['start', 'end', 'remaining', 'seats'],
        properties: {
          start: string,
          end: string,
          remaining: integer,
          seats: integer,
        },
      },
    },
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
    // Not described yet: issued on the invoice's first download and kept on
    // the order (docs: Checkout and orders, Invoices).
    invoice: {
      type: ['object', 'null'],
      required: ['number', 'issuedAt'],
      properties: { number: string, issuedAt: string },
    },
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
 * One thing an order gives (HoldingView), as the order page reads it. Not
 * described yet; Buildbase's docs and SDK name `_id`, `kind`, `state`
 * (available, not_yet, expired or revoked) and `content`, there only while
 * it is available. A file's content holds its releases and their files.
 */
export const holding: Schema = {
  type: 'object',
  required: ['_id', 'kind', 'state'],
  properties: {
    _id: id24,
    kind: string,
    state: {
      type: 'string',
      enum: ['available', 'not_yet', 'expired', 'revoked'],
    },
    title: stringOrNull,
    itemTitle: stringOrNull,
    content: {
      type: ['object', 'null'],
      properties: {
        releases: {
          type: 'array',
          items: {
            type: 'object',
            required: ['_id', 'files'],
            properties: {
              _id: id24,
              version: string,
              publishedAt: stringOrNull,
              files: {
                type: 'array',
                items: {
                  type: 'object',
                  required: ['_id', 'name'],
                  properties: { _id: id24, name: string, size: integer },
                },
              },
            },
          },
        },
      },
    },
  },
};

/**
 * storefront.orders.downloads.create, 200. Not described yet; the
 * description promises a `url` to GET /api/v1/downloads/{orgId} and its
 * `expiresAt`.
 */
export const orderDownload: Schema = {
  type: 'object',
  required: ['url', 'expiresAt'],
  properties: {
    url: { type: 'string', pattern: '/api/v1/downloads/' },
    expiresAt: string,
  },
};

/**
 * storefront.orders.invoicePdf.list, 200: the paid order's invoice, as a
 * PDF (the contract's default answer, not described yet). Checked as text:
 * a PDF opens with `%PDF-`.
 */
export const invoicePdf: Schema = { type: 'string', pattern: '^%PDF-' };

/**
 * The guest order read back by its token, 200. Not described yet; the
 * description promises the order with its `holdings` and `subscription`,
 * and Buildbase answers them side by side: `{ order, holdings,
 * subscription }`, read from a paid dev order (#794).
 */
export const guestOrder: Schema = {
  type: 'object',
  required: ['order', 'holdings', 'subscription'],
  properties: {
    order,
    holdings: { type: 'array', items: holding },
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

/** One shipping rate (#349): ShippingRateView in @buildbase/sdk. */
export const shippingRate: Schema = {
  type: 'object',
  required: ['id', 'name', 'amount', 'currency', 'countries', 'basis'],
  properties: {
    id: id24,
    name: string,
    amount: integer,
    currency: string,
    countries: { type: 'array', items: string },
    basis: {
      type: 'string',
      enum: ['flat', 'weight', 'subtotal', 'items', 'carrier'],
    },
    pickup: { type: 'boolean' },
  },
};

/**
 * workspaces.calendarSync.list, 200: the seller's calendar and meeting
 * links (SellerCalendarSyncView, @buildbase/sdk 1.25). The OpenAPI answer
 * is "not described yet"; the SDK's types describe it.
 */
export const calendarSync: Schema = {
  type: 'object',
  required: ['available', 'connections', 'meeting'],
  properties: {
    available: {
      type: 'object',
      required: ['google', 'microsoft', 'zoom'],
      properties: {
        google: { type: 'boolean' },
        microsoft: { type: 'boolean' },
        zoom: { type: 'boolean' },
      },
    },
    connections: {
      type: 'array',
      items: {
        type: 'object',
        required: [
          'provider',
          'status',
          'accountEmail',
          'readBusy',
          'writeEvents',
          'connectedAt',
          'lastSyncAt',
          'lastError',
          'lastErrorAt',
        ],
        properties: {
          provider: { type: 'string', enum: ['google', 'microsoft', 'zoom'] },
          status: { type: 'string', enum: ['pending', 'active', 'error'] },
          accountEmail: stringOrNull,
          readBusy: { type: 'boolean' },
          writeEvents: { type: 'boolean' },
          connectedAt: stringOrNull,
          lastSyncAt: stringOrNull,
          lastError: stringOrNull,
          lastErrorAt: stringOrNull,
        },
      },
    },
    meeting: {
      type: 'object',
      required: ['provider', 'linkUrl'],
      properties: {
        provider: {
          type: 'string',
          enum: ['none', 'google_meet', 'microsoft_teams', 'zoom', 'link'],
        },
        linkUrl: stringOrNull,
      },
    },
  },
};

/** workspaces.shippingRates.list, 200: the workspace's own rates. */
export const shippingRates: Schema = {
  type: 'object',
  required: ['docs'],
  properties: { docs: { type: 'array', items: shippingRate } },
};

/**
 * itemTypes.get, 200: one item type as its app set it up. A type of
 * something shipped says in `definition.shipping` where it may go (#349).
 */
export const itemType: Schema = {
  type: 'object',
  required: ['key', 'name', 'version', 'definition'],
  properties: {
    key: string,
    name: string,
    version: integer,
    definition: {
      type: 'object',
      properties: {
        shipping: {
          type: ['object', 'null'],
          properties: { countries: { type: 'array', items: string } },
        },
      },
    },
  },
};

/**
 * workspaces.items.list, 200: a page of the workspace's own items, each as
 * items.get answers it, with the page's counts (#188's product picker).
 */
export const workspaceItems: Schema = {
  type: 'object',
  required: ['docs', 'counts', 'hasNextPage', 'page', 'totalDocs'],
  properties: {
    docs: { type: 'array', items: item },
    counts: { type: 'object' },
    hasNextPage: { type: 'boolean' },
    page: { type: 'number' },
    totalDocs: { type: 'number' },
  },
};

/**
 * workspaces.items.get, 200: one of the workspace's own items as its seller
 * reads it (ItemView, @buildbase/sdk 1.9): items.get's item with any status,
 * its problems, and each benefit in full, for product-empty (#357). The
 * OpenAPI answer is "not described yet"; the SDK's types describe it.
 */
export const sellerItem: Schema = {
  ...item,
  required: [
    ...(item.required ?? []).filter((key) => key !== 'restricted'),
    'problems',
  ],
  properties: {
    ...item.properties,
    status: {
      type: 'string',
      enum: [
        'draft',
        'pending_review',
        'published',
        'unlisted',
        'rejected',
        'archived',
      ],
    },
    problems: {
      type: 'array',
      items: {
        type: 'object',
        required: ['path', 'code', 'message'],
        properties: { path: string, code: string, message: string },
      },
    },
    benefits: {
      type: 'array',
      items: {
        type: 'object',
        required: ['id', 'kind'],
        properties: {
          id: string,
          kind: string,
          title: string,
          seriesId: string,
          updatePolicy: {
            type: 'string',
            enum: ['latest', 'purchased', 'until'],
          },
          url: string,
          text: string,
        },
      },
    },
  },
};

/**
 * workspaces.releases.list, 200: a page of the workspace's file releases
 * (ReleaseListPage, @buildbase/sdk 1.9), by seriesId and status. The
 * OpenAPI answer is "not described yet"; the SDK's types describe it.
 */
export const workspaceReleases: Schema = {
  type: 'object',
  required: ['docs'],
  properties: {
    docs: {
      type: 'array',
      items: {
        type: 'object',
        required: [
          '_id',
          'seriesId',
          'sellerId',
          'version',
          'notes',
          'status',
          'files',
          'publishedAt',
          'createdAt',
          'updatedAt',
        ],
        properties: {
          _id: string,
          seriesId: string,
          sellerId: string,
          version: string,
          notes: stringOrNull,
          status: { type: 'string', enum: ['draft', 'published'] },
          files: { type: 'array' },
          publishedAt: stringOrNull,
          createdAt: string,
          updatedAt: string,
        },
      },
    },
    totalDocs: integer,
    page: integer,
    limit: integer,
    hasNextPage: { type: 'boolean' },
  },
};

/**
 * One sale as its seller reads it (SaleView): the order with the app's fee
 * and the seller's share. The SDK's types (@buildbase/sdk 1.9) describe it;
 * the OpenAPI answer is "not described yet" beyond a page of docs.
 */
export const sale: Schema = {
  ...order,
  required: [...(order.required ?? []), 'appFee', 'sellerAmount'],
  properties: { ...order.properties, appFee: integer, sellerAmount: integer },
};

/** workspaces.sales.list, 200: a page of the workspace's sales (#438). */
export const workspaceSales: Schema = {
  type: 'object',
  required: ['docs', 'hasNextPage', 'page', 'totalDocs', 'totalPages'],
  properties: {
    docs: { type: 'array', items: sale },
    hasNextPage: { type: 'boolean' },
    hasPrevPage: { type: 'boolean' },
    limit: integer,
    page: integer,
    totalDocs: integer,
    totalPages: integer,
  },
};

/**
 * workspaces.sales.refund.create, 200: the order as it now stands and the
 * refund made. Not described yet (OpenAPI); the SDK 1.25 types say so.
 */
export const saleRefunded: Schema = {
  type: 'object',
  required: ['order', 'refund'],
  properties: {
    order: sale,
    refund: {
      type: 'object',
      required: ['id', 'amount'],
      properties: { id: id24, amount: integer },
    },
  },
};

/**
 * workspaces.sales.refund.create, 409 with `seenRefunded` (#1553): somebody
 * refunded the order meanwhile; `refunded` and `left` are where it stands
 * now, in minor units (saas-os/os refunds.service, SDK 1.25 docs).
 */
export const refundRaced: Schema = {
  type: 'object',
  required: ['error', 'message', 'code', 'refunded', 'left'],
  properties: {
    error: { type: 'boolean', const: true },
    message: string,
    code: { type: 'string', enum: ['ORDER_STATE_CONFLICT'] },
    refunded: integer,
    left: integer,
  },
};

/**
 * workspaces.sales.receipt.resend.create (#1553). The 200 is "not
 * described yet"; the operation's description promises `sentTo`, the
 * address masked. Past a minute or three a day, 429 RECEIPT_LIMITED with
 * `retryAfter` in seconds (and a Retry-After header).
 */
export const receiptResent: Schema = {
  type: 'object',
  required: ['sentTo'],
  properties: { sentTo: string },
};
export const receiptLimited: Schema = {
  type: 'object',
  required: ['error', 'message', 'code', 'retryAfter'],
  properties: {
    error: { type: 'boolean', const: true },
    message: string,
    code: { type: 'string', enum: ['RECEIPT_LIMITED'] },
    retryAfter: integer,
  },
};

/**
 * server.commerce.sellers.pause.create, 200: the seller as the app's server
 * reads it (`SellerServerView`): no email, Stripe account or payout detail.
 */
export const pausedSeller: Schema = {
  type: 'object',
  required: ['id', 'workspaceId', 'status', 'pausedBy'],
  properties: {
    id: { type: 'string' },
    workspaceId: { type: 'string' },
    status: { type: 'string' },
    pausedBy: { type: 'string', const: 'org' },
  },
};

/**
 * server.commerce.sellers.list, 200, asked for one workspace's seller (#771).
 */
export const serverSellers: Schema = {
  type: 'object',
  required: ['docs', 'next'],
  properties: {
    docs: {
      type: 'array',
      items: {
        type: 'object',
        required: ['id', 'workspaceId', 'status'],
        properties: {
          id: { type: 'string' },
          workspaceId: { type: 'string' },
          status: { type: 'string' },
        },
      },
    },
  },
};

/**
 * token.exchange.create, 200: an org API key's session, for the sites
 * Worker's item reads on /buy (#190). Buildbase's observed answer.
 */
export const tokenExchange: Schema = {
  type: 'object',
  required: ['sessionId', 'expiresIn'],
  properties: {
    sessionId: { type: 'string' },
    expiresIn: { type: 'integer' },
    orgId: { type: 'string' },
    userId: { type: 'string' },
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
  // A call's free times (#370), read by the sites Worker for /buy.
  'items.slots.list': {
    path: 'GET /api/v1/public/items/{id}/slots',
    answers: {
      200: itemSlots,
      400: validationRefusal,
      404: commerceRefusal('ITEM_NOT_FOUND'),
      422: commerceRefusal('CHECKOUT_REFUSED'),
      503: commerceRefusal('SELLING_UNAVAILABLE'),
    },
  },
  // Guest checkout from the app's server (#350): the org API key and the
  // buyer's own address, so the guest limits count each buyer. The body
  // and answers are the browser route's.
  'server.commerce.guest.items.checkout.create': {
    path: 'POST /api/v1/server/commerce/guest/items/{itemId}/checkout',
    answers: {
      200: guestCheckout,
      400: validationRefusal,
      404: commerceRefusal('ITEM_NOT_FOUND'),
      409: commerceRefusal(
        'OUT_OF_STOCK',
        'SELLER_CANNOT_SELL',
        'SLOT_UNAVAILABLE'
      ),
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
  // A guest's booking, moved or cancelled by the order's token (#371).
  'storefront.orders.booking.list': {
    path: 'GET /api/v1/guest/{orgId}/orders/{id}/booking',
    answers: {
      200: guestBooking,
      400: validationRefusal,
      404: commerceRefusal('BOOKING_NOT_FOUND'),
    },
  },
  'storefront.orders.booking.cancel.create': {
    path: 'POST /api/v1/guest/{orgId}/orders/{id}/booking/cancel',
    answers: {
      200: cancelledBooking,
      400: validationRefusal,
      404: commerceRefusal('BOOKING_NOT_FOUND'),
      422: commerceRefusal('BOOKING_CHANGE_REFUSED'),
    },
  },
  'storefront.orders.booking.reschedule.create': {
    path: 'POST /api/v1/guest/{orgId}/orders/{id}/booking/reschedule',
    answers: {
      200: guestBooking,
      400: validationRefusal,
      404: commerceRefusal('BOOKING_NOT_FOUND'),
      409: commerceRefusal('SLOT_UNAVAILABLE'),
      422: commerceRefusal('BOOKING_CHANGE_REFUSED'),
    },
  },
  'storefront.orders.downloads.create': {
    path: 'POST /api/v1/guest/{orgId}/orders/{id}/downloads',
    answers: {
      200: orderDownload,
      400: validationRefusal,
      403: commerceRefusal('DOWNLOAD_LIMIT_REACHED'),
      404: commerceRefusal('ORDER_NOT_FOUND', 'FILE_NOT_FOUND'),
    },
  },
  'storefront.orders.invoicePdf.list': {
    path: 'GET /api/v1/guest/{orgId}/orders/{id}/invoice.pdf',
    answers: {
      200: invoicePdf,
      400: validationRefusal,
      404: orgNotFound,
      // The seller set up no invoice details (problem no_issuer), read
      // from a paid dev order (#798).
      409: commerceRefusal('INVOICE_UNAVAILABLE'),
    },
  },
  'workspaces.selling.list': {
    path: 'GET /api/v1/public/workspaces/{workspaceId}/selling',
    answers: { 200: workspaceSelling },
  },
  // Asked before a page is deleted (sold.ts). Not published yet. 404 while its
  // setting is off.
  'workspaces.selling.stopUnsold.create': {
    path: 'POST /api/v1/public/workspaces/{workspaceId}/selling/stop-unsold',
    answers: {
      200: {
        type: 'object',
        required: ['sold', 'ended'],
        properties: { sold: { type: 'boolean', const: false }, ended: integer },
      },
      409: commerceRefusal('SELLER_HAS_ORDERS'),
      502: commerceRefusal('STRIPE_ERROR'),
    },
  },
  // Who sells by law (#1554), SellingApi.saveSellerDetails in
  // @buildbase/sdk 1.25.0, answering SellerDetailsView. 404 while the app
  // doesn't ask sellers for it (and before there's a seller); 422 with
  // the fields still asked for.
  'workspaces.selling.contact.update': {
    path: 'PUT /api/v1/public/workspaces/{workspaceId}/selling/contact',
    answers: {
      200: {
        type: 'object',
        required: ['legalName', 'business', 'address'],
        properties: {
          legalName: string,
          business: { type: ['boolean', 'null'] },
          address: { type: ['string', 'null'] },
        },
      },
      404: commerceRefusal('SELLING_UNAVAILABLE'),
      422: {
        type: 'object',
        required: ['error', 'message', 'code', 'fields'],
        properties: {
          error: { type: 'boolean', const: true },
          message: string,
          code: { type: 'string', enum: ['SELLER_DETAILS_NEEDED'] },
          fields: { type: 'array', items: string },
        },
      },
    },
  },
  'workspaces.items.list': {
    path: 'GET /api/v1/public/workspaces/{workspaceId}/items',
    answers: { 200: workspaceItems },
  },
  // A new draft (#369). The OpenAPI answers are "not described yet"; the
  // description names the refusals, and the SDK's types the item.
  'workspaces.items.create': {
    path: 'POST /api/v1/public/workspaces/{workspaceId}/items',
    answers: {
      201: sellerItem,
      422: commerceRefusal('ITEM_INVALID'),
    },
  },
  'workspaces.items.get': {
    path: 'GET /api/v1/public/workspaces/{workspaceId}/items/{id}',
    answers: {
      200: sellerItem,
      400: validationRefusal,
      404: commerceRefusal('ITEM_NOT_FOUND'),
    },
  },
  // The creator's calendar and meeting links for calls (#265).
  'workspaces.calendarSync.list': {
    path: 'GET /api/v1/public/workspaces/{workspaceId}/calendar-sync',
    answers: { 200: calendarSync },
  },
  'workspaces.calendarSync.meeting.update': {
    path: 'PUT /api/v1/public/workspaces/{workspaceId}/calendar-sync/meeting',
    answers: {
      200: calendarSync,
      422: commerceRefusal('CALENDAR_SYNC_REFUSED'),
    },
  },
  'workspaces.shippingRates.list': {
    path: 'GET /api/v1/public/workspaces/{workspaceId}/shipping-rates',
    answers: { 200: shippingRates },
  },
  'server.commerce.shippingRates.list': {
    path: 'GET /api/v1/server/commerce/shipping-rates',
    answers: { 200: shippingRates, 400: validationRefusal },
  },
  'itemTypes.get': {
    path: 'GET /api/v1/public/item-types/{key}',
    answers: { 200: itemType },
  },
  'workspaces.releases.list': {
    path: 'GET /api/v1/public/workspaces/{workspaceId}/releases',
    answers: { 200: workspaceReleases },
  },
  'workspaces.sales.list': {
    path: 'GET /api/v1/public/workspaces/{workspaceId}/sales',
    answers: { 200: workspaceSales, 400: validationRefusal },
  },
  'workspaces.sales.refund.create': {
    path: 'POST /api/v1/public/workspaces/{workspaceId}/sales/{id}/refund',
    answers: {
      200: saleRefunded,
      404: commerceRefusal('ORDER_NOT_FOUND'),
      409: refundRaced,
      422: commerceRefusal('REFUND_REFUSED'),
    },
  },
  'workspaces.sales.receipt.resend.create': {
    path: 'POST /api/v1/public/workspaces/{workspaceId}/sales/{id}/receipt/resend',
    answers: {
      200: receiptResent,
      404: commerceRefusal('ORDER_NOT_FOUND'),
      409: commerceRefusal('ORDER_STATE_CONFLICT'),
      429: receiptLimited,
    },
  },
  // The answer is "not described yet" (org API): the order as the seller's
  // list has it, whose fields the emails to buyers read (#279).
  'server.commerce.orders.get': {
    path: 'GET /api/v1/server/commerce/orders/{id}',
    answers: { 200: order, 404: commerceRefusal('ORDER_NOT_FOUND') },
  },
  'token.exchange.create': {
    path: 'POST /api/v1/public/token/exchange',
    answers: { 200: tokenExchange, 400: validationRefusal },
  },
  'server.commerce.sellers.list': {
    path: 'GET /api/v1/server/commerce/sellers',
    answers: { 200: serverSellers, 400: validationRefusal },
  },
  'server.commerce.sellers.pause.create': {
    path: 'POST /api/v1/server/commerce/sellers/{id}/pause',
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
