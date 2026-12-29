// The selling half of the stand-in Buildbase server (e2e/mock-buildbase.mjs),
// kept apart and free of HTTP so the contract test
// (src/lib/selling/stand-in.test.ts) can call it directly and check every
// answer against Buildbase's published API contract.
//
// Buildbase routes it answers, with Buildbase's shapes:
//
// - GET /api/v1/public/items/:id (items.get): an item as a buyer sees it.
// - GET /api/v1/public/items/:id/slots (items.slots.list, #370): a call's
//   free times, worked out by Buildbase's own SDK from the item's hours. A
//   checkout with `slotStart` holds its places until it's paid, claimed or
//   left, and a time that's gone is refused as Buildbase refuses it.
//   Needs a credential (x-session-id or authorization), as Buildbase does.
// - POST /api/v1/server/commerce/guest/items/:id/checkout
//   (server.commerce.guest.items.checkout.create, #350): a guest's checkout by
//   name and email, started by the app's server with the org API key
//   (401 without it) and the buyer's own address (buyerIp, required).
//   Answers { order, url, token }, the url being this server's /item-checkout
//   page, whose Pay and Cancel buttons send the browser back as Stripe's page
//   does. Refusals are Buildbase's commerce refusals, { error, message, code }.
//   An `Idempotency-Key` works as Buildbase's: the same press again gets the
//   first answer as it was, with `Idempotent-Replayed: true`, and the same
//   key with other words is refused, 422 IDEMPOTENCY_KEY_REUSED. Only an
//   answer that worked is kept.
// - GET /api/v1/guest/:orgId/orders/:id with x-order-token: the order read
//   back by its token, as { order, holdings, subscription }. A paid order
//   holds one file grant, its release holding one made-up file, or, for an
//   item whose content is message (a tip's thank-you, #361), one message
//   grant with no title.
// - GET /api/v1/guest/:orgId/orders/:id/booking, and POST .../booking/cancel
//   and .../booking/reschedule { slotStart } with x-order-token (#371): the
//   call an order booked, what its buyer may do now, and doing it, by the
//   item's own rules as Buildbase's SDK reads them. A cancel in time gives
//   the money back as the rule says.
// - POST /api/v1/guest/:orgId/orders/:id/downloads with x-order-token and
//   { grantId, fileId } (storefront.orders.downloads.create): a five-minute
//   link to this server's /api/v1/downloads/:orgId, which answers the
//   made-up file. Paying sends the browser to the successUrl with `order`
//   and `token` added, as Buildbase does.
// - GET /api/v1/guest/:orgId/orders/:id/invoice.pdf with x-order-token
//   (storefront.orders.invoicePdf.list): a paid order's invoice, a made-up
//   PDF. The first download issues it and keeps `invoice` ({ number,
//   issuedAt }) on the order, as Buildbase does. An unpaid order, a wrong
//   token or another org's order is 404 { success: false, message }.
// - POST /api/v1/guest/:orgId/orders/:id/invoice/send with x-order-token
//   (storefront.orders.invoice.send.create): emails it to the order's own
//   address, as { sentTo }; a second time too soon is 429 RECEIPT_LIMITED.
// - /api/v1/server/commerce/guest/orders/:id and all of the above under it:
//   the same, asked by the app's server with the org API key (401 without
//   it), x-order-token and the visitor's address in x-buyer-ip.
// - POST /api/v1/guest/:orgId/orders/:id/parts/:index/pay with
//   x-order-token (#395): the checkout page of a deposit order's second
//   part, only once its card was refused. A price with a deposit opens its
//   checkout for the first part, as Buildbase does; paid, the order is
//   partially_paid, then paid.
// - GET /api/v1/public/workspaces/:id/sales/:orderId, and POST its /refund,
//   /lines/1/fulfil and /parts/1/charge (#395), as the page's seller. A
//   refund with `seenRefunded` that isn't what the order has refunded now
//   is 409 ORDER_STATE_CONFLICT with `refunded` and `left`, before anything
//   goes back (#1553), as Buildbase answers two people refunding at once.
// - POST /api/v1/public/workspaces/:id/sales/:orderId/receipt/resend
//   (workspaces.sales.receipt.resend.create, #1553): the receipt sent again,
//   { sentTo } masked, for a member who may manage selling (403 for any
//   other role). Once a minute and three times a day for each order: past
//   that 429 RECEIPT_LIMITED with `retryAfter` (seconds) and a Retry-After
//   header's worth. 404 ORDER_NOT_FOUND for an order never paid or with no
//   buyer's email. No email is sent or kept; only the time of each send.
// - POST /e2e/order { orderId, rest?, refunded?, refuseCharge?, refundedBy?,
//   refundFailed?, receiptSends?, receiptDown? } sets how such an order goes
//   on: refundFailed true makes its refund one the bank sent back, rest
//   'failed' or 'paid', refunded true for all of it, refundedBy an amount
//   somebody else refunded meanwhile (#1553), receiptSends that many sends
//   of its receipt an hour ago, receiptDown true for a resend that answers
//   502. Test only.
// - POST /e2e/old-platform { workspaceId, on }: that workspace's routes act
//   as a platform from before the selling release (#1553): no resend route
//   (a bare 404), and a refund body with `seenRefunded` or `tellBuyer`
//   refused (400) as an older body check refuses unknown fields.
// - GET /api/v1/public/workspaces/:id/selling (workspaces.selling.list):
//   { seller, selling }, seller null before the workspace starts selling.
//   `selling.needsSellerDetails` is true only once a test turns it on
//   (POST /e2e/seller-details), as Buildbase's setting is off today (#1554).
// - PUT /api/v1/public/workspaces/:id/selling/contact (#1554, the SDK's
//   SellingApi.saveSellerDetails): who sells by law, for a member with
//   workspace:selling:manage. 404 SELLING_UNAVAILABLE while the setting is
//   off or before the workspace has a seller; 422 SELLER_DETAILS_NEEDED
//   with `fields` for a legal name out of 2 to 200 characters or an
//   address over 300; what's left out stays as it was. Kept per
//   workspace, and a paid order carries them as `sellerAtSale`.
// - POST /api/v1/public/workspaces/:id/selling/stop-unsold: ends the open
//   checkouts of a workspace that hasn't sold, { sold: false, ended }; one
//   that sold is 409 SELLER_HAS_ORDERS. Not published yet.
// - GET /api/v1/public/workspaces/:id/items (workspaces.items.list): the
//   workspace's own items, newest first, by `status` (#188's picker).
// - POST /api/v1/public/workspaces/:id/items (workspaces.items.create, #369):
//   a new draft. Refused (422 ITEM_INVALID) when a fixed price has no whole
//   amount above 0, as Buildbase refuses it, draft or not.
// - GET /api/v1/public/workspaces/:id/items/:itemId (workspaces.items.get):
//   one of the workspace's own items as its seller reads it, its benefits in
//   full (a file's seriesId, a link's url, a message's text), for the
//   publish checks' product-empty (#357). Another workspace's is 404.
// - PUT on the same address (workspaces.items.update): the item's content,
//   whole, as Buildbase saves it: a benefit left out is gone (#1597).
// - POST its /publish: a draft goes out, published from now (#1597); and
//   its /archive takes it off sale (#386).
// - GET /api/v1/public/workspaces/:id/releases (workspaces.releases.list):
//   the releases of the workspace's file series, by `seriesId` and
//   `status`. A file item has one release, published unless its content is
//   draft-file.
// - GET /api/v1/public/workspaces/:id/sales/bookings and GET
//   /api/v1/server/commerce/bookings (#372): the seller's booked calls, for
//   the Bookings screen and the calendar address. Read only here.
// - GET /api/v1/public/workspaces/:id/sales (workspaces.sales.list): the
//   workspace's orders as its seller reads them (SaleView: the order with
//   appFee and sellerAmount), newest first, `limit` and `page` as Buildbase
//   pages them, by `paymentStatus` when asked (#438's Sales tab).
// - GET /api/v1/server/commerce/buyers/orders?email=&sellerType=&sellerId=
//   with the org API key: what a proven email bought from one seller, each
//   with its token (#381), for the sites Worker's /account.
// - GET /api/v1/server/commerce/orders/:id (server.commerce.orders.get, the
//   org API key only): one order, as the sites Worker reads each buyer's
//   before it emails them (#279). 404 ORDER_NOT_FOUND for no such order.
// - GET and POST /api/v1/public/workspaces/:id/shipping-rates
//   (workspaces.shippingRates.list, .create, #349): the workspace's shipping
//   rates, as { docs }. GET /api/v1/public/item-types/physical
//   (itemTypes.get): the item type of something shipped, with the countries
//   it may go to (MADE_UP_SHIPS_TO). The list of every type isn't answered,
//   so the app offers no product kind the tests don't ask for.
// - GET /api/v1/public/workspaces/:id/calendar-sync (#265), PUT its
//   /meeting, POST its /:provider/connect, PATCH and DELETE its /:provider
//   (workspaces.calendarSync.*): the seller's calendar and meeting links.
//   Connecting skips the provider's own page: the seller is sent straight
//   back with calendar_sync=connected. Busy times aren't taken off here.
// - GET /api/v1/server/commerce/shipping-rates?sellerId= with the org API key
//   (server.commerce.shippingRates.list, #400): the same rates, as the sites
//   Worker reads them for /buy. A checkout of a shipped product is refused
//   when no rate reaches `buyerCountry` (shipping_no_rate); paid, the order
//   has its shipping, a made-up address and its shipments.
// - GET, POST /api/v1/public/workspaces/:id/sales/:orderId/shipments and
//   POST .../shipments/:shipmentId/status: a sale's parcels, as its seller
//   makes and moves them (#401).
// - Sellers' discount codes (#263), and `couponCode` at a checkout: in
//   e2e/stand-in-coupons.mjs.
// - GET /api/docs/path?path=legal/seller-terms (or the fans' terms,
//   legal/page-affiliate-terms) with the org API key: the
//   made-up Seller terms (MADE_UP_SELLER_TERMS), as Start selling reads
//   them (#187).
// - POST /api/v1/public/token/exchange (token.exchange.create): the org API
//   key exchanged for a session, as the sites Worker does to read items for
//   /buy (#190). Refused (401) for any other token.
// - GET /api/v1/server/commerce/sellers?workspaceId=
//   (server.commerce.sellers.list, the org API key only): the seller of a
//   workspace, for the staff pause (#771). 400 for any other filter.
// - POST /api/v1/server/commerce/sellers/:id/pause
//   (server.commerce.sellers.pause.create, the org API key only): pauses the
//   seller; 409 SELLER_STATE_CONFLICT when it is already paused.
//
// Test helpers (test only, never in Buildbase):
//
// - POST /e2e/seller { workspaceId, state }: the workspace's seller is none,
//   onboarding, ready, payouts_paused (can sell, payouts off), restricted or
//   paused. GET /e2e/seller?workspaceId=
//   reads it back.
// - POST /e2e/item { workspaceId, id?, title?, state?, amount?, currency?,
//   stock?, typeKey?, content? }: makes an item on sale (or changes one by
//   id). state is on_sale, sold_out or removed; a new amount retires the old
//   price and adds a new one, as a price change in Buildbase does. content
//   is what it gives buyers: file (a published release, the default),
//   draft-file (a release not yet published), link, message or none.
//   pwyw { minimum, suggested?, maximum? } makes the price pay what you
//   want instead (#357), and retires the old one as a new amount does.
//   A shipped product (#349) is typeKey physical with sizes: options
//   ([{ id, name, values: [{ id, label }] }]) and variants ([{ id, label,
//   optionValues, amount, stock?, weightGrams? }]), each with its own price.
//   Sent again with an id, variants take the place of the ones it had;
//   stocks ({ variantId: left }) changes only how many are left.
//   booking gives a call (#369, typeKey call) its hours and rules, as
//   Buildbase's item has them.
//   A tip (#361) is typeKey tip, content message and a pwyw price. A new
//   item with amount 0 is typeKey free-download unless given one (#365).
//   A service (#348) is service { days?, tiers: [{ label?, amount, deposit?,
//   stock? }], questions? }: one variant for each package (deposit in basis
//   points), its own `delivery_days` and questions, as Buildbase's item
//   carries them, with content manual. Sent again, it replaces them.
//   A membership (#346) is membership { trialDays?, tiers: [{ name, month,
//   year?, perks? }] }: a variant for each tier and period, which renews
//   (e2e/stand-in-memberships.mjs).
//   draft true makes it a draft, never published (#1597).
//   perBuyerLimit sets the variant's per-buyer limit, null takes it off; a
//   new free-download has 1, as the app now makes them (#1279).
//   Answers { id, item }.
// - POST /e2e/shipment { orderId, status, carrier?, trackingNumber?,
//   trackingUrl?, linkable? }: a parcel of a paid shipped order (#400), or
//   its newest one moved to another status.
// - POST /e2e/shipping { workspaceId, rates }: the workspace's shipping
//   rates (#349), in place of the ones it had. Each takes what Buildbase's
//   does (name, amount, currency, countries and the rest).
// - POST /e2e/take-slot { id, slotStart }: someone else takes every place
//   on a call's time (#370), as a buyer paying meanwhile does.
// - POST /e2e/calendar-sync { workspaceId, available?, status? }: which
//   accounts can be connected (none, until a test says), and the state its
//   connections are in now.
// - POST /e2e/order-link { orderId, masked }: whether the order's link shows
//   only part of its email and gives the invoice by email, as Buildbase can a
//   while after paying.
// - POST /e2e/booking-soon { orderId, minutes }: the order's booking now
//   starts that many minutes from now, so its rules' windows close (#371).
// - POST /e2e/stop-unsold { workspaceId, answer }: what the route below
//   answers it from then on: off (404), busy (502) or sold (409).
// - POST /e2e/seller-details { on?, down?, workspaceId?, details? } (#1554):
//   `on` turns Buildbase asking who sells on or off, `down` makes the
//   save answer 502, scoped like selling-off; `details` sets who sells for
//   the workspace (a seller who started before). GET /e2e/seller-details
//   ?workspaceId= reads them back, with how many saves were taken.
// - POST /e2e/selling-off { off, workspaceId? }: selling switched off
//   (503 SELLING_UNAVAILABLE), for that workspace's items only when one is
//   given, so tests running side by side don't see it.
// - POST /e2e/rate-limit { on, workspaceId?, buyerIp? }: guest checkouts
//   answer 429 GUEST_CHECKOUT_LIMITED, scoped the same way, or only those
//   from that buyer address, as Buildbase counts each address on its own.
// - POST /e2e/open-payments { workspaceId, on }: guest checkouts there answer
//   429 TOO_MANY_OPEN_CHECKOUTS, as Buildbase does for a visitor whose unpaid
//   checkouts already hold stock or a time at that seller.
// - GET /e2e/calls?workspaceId=: every checkout and pause call, oldest first,
//   with what was asked and how it was answered. Buyers' names and emails are
//   never kept in the log.
// - POST /e2e/fee-rule { workspaceId, rule }: the fee rule (`selling.feeRule`,
//   Buildbase's Money step) that workspace reads from now on: 'now' or
//   'raised', the two MADE_UP_FEE_RULES below (#198). Buildbase keeps one
//   rule per app; it's kept per workspace here so tests running side by
//   side don't see each other's.
// - POST /e2e/fee-year { workspaceId, limit, paid?, endsAt? }: a yearly limit
//   on the fee (`selling.feeYearlyLimit`) for that workspace, in cents, and its
//   year so far (`seller.feeYear`); with no endsAt it hasn't sold yet. None
//   until asked, as from an older Buildbase. Every amount is made up.
// - GET /e2e/reads?workspaceId=: every seller and item read (items.get,
//   workspaces.selling.list), oldest first, so a test can show a page of
//   free sections asks Buildbase nothing about selling (#192).
// - GET /e2e/receipts?workspaceId=: the receipt links Buildbase would mail
//   for each paid or claimed order (#365), newest last, as { orderId, link }.
//   Buildbase links the org's Order page setting; here it is the order's
//   own return address, the page's /order, with `order` and `token` added.
//
// A free price (amount 0) is claimed at once (#365): the order completes
// with no checkout page. When the variant has a per-buyer limit
// (`stock.perBuyerLimit`), a claim by an email that already holds that many
// is refused, 422 CHECKOUT_REFUSED with the problem code
// CLAIMED_AGAIN_PROBLEM (`buyer_limit_reached`, as Buildbase answers it
// since its per-buyer limit counts guests' earlier orders, #1279); only a hash of the email is kept for it. With no limit the same
// email claims again and again, as Buildbase let it on dev (#1279).
//
// Every id, name and amount here is made up for the tests.
import { MADE_UP_FAN_TERMS } from './stand-in-affiliates.mjs';
import { createCoupons } from './stand-in-coupons.mjs';
import {
  createMemberships,
  membershipOptions,
  membershipVariants,
} from './stand-in-memberships.mjs';
import { createHash, randomBytes } from 'node:crypto';
import {
  availableSlots,
  bookingActions,
  bookingChangeProblem,
  slotEnd,
  slotProblem,
  slotRun,
} from '@buildbase/sdk';

/**
 * The problem code of a second free claim by one email, as the app reads
 * it (CLAIMED_AGAIN_PROBLEMS in src/lib/selling/buy.ts). [dev check #366]
 */
export const CLAIMED_AGAIN_PROBLEM = 'buyer_limit_reached';

/** The made-up organization id in e2e/e2e.env. */
export const STAND_IN_ORG = '000000000000000000000e2e';

/**
 * MADE UP fee rules, in Buildbase's shape (`selling.feeRule`), for the
 * tests only: not Levuche's fee, which is the owner's and lives only in
 * Buildbase. e2e/e2e.env's SELLER_TERMS_VERSIONS names them by hash
 * (stand-in.test.ts checks the two agree).
 */
/**
 * MADE UP Seller terms, in the shape Buildbase's Docs keeps
 * `legal/seller-terms` (a front matter block, then the body), for the tests
 * only: not Levuche's Seller terms. e2e/e2e.env's SELLER_TERMS_VERSIONS
 * names e2e-1 by this body's hash (stand-in.test.ts checks the two agree).
 */
export const MADE_UP_SELLER_TERMS = [
  '---',
  'version: e2e-1',
  'effectiveAt: 2026-01-01',
  '---',
  '# Made-up Seller terms for the tests',
  '',
  'These words stand in for the Seller terms in the end-to-end tests.',
  '',
  '- You are the seller.',
  '- Refunds are yours.',
  '',
].join('\n');

/** The docs the stand-in has, by path. */
const MADE_UP_DOCS = {
  'legal/seller-terms': {
    title: 'Seller terms',
    content: MADE_UP_SELLER_TERMS,
  },
  'legal/page-affiliate-terms': {
    title: 'Page affiliate terms',
    content: MADE_UP_FAN_TERMS,
  },
};

/** MADE UP: where the stand-in's shipped products may go (#349). */
export const MADE_UP_SHIPS_TO = ['US', 'CA', 'AU'];

/** MADE UP: where every paid shipped order goes (#400). */
export const MADE_UP_ADDRESS = {
  name: 'Test Buyer',
  line1: '12 Made Up Street',
  line2: null,
  city: 'Testville',
  state: 'OR',
  postalCode: '97000',
};

/** The item type of something shipped, as its creator's app reads it. */
export const SHIPPED_ITEM_TYPE = {
  key: 'physical',
  name: 'Physical product',
  description: '',
  version: 1,
  definition: {
    key: 'physical',
    name: 'Physical product',
    sellers: ['workspace'],
    pricing: { modes: ['fixed'], currencies: ['usd'], oneTime: true },
    maxVariants: 60,
    optionAxes: true,
    stock: { modes: ['none', 'single', 'counted'], perBuyerLimit: true },
    benefits: [],
    fields: [],
    variantFields: [],
    questions: [],
    sellerQuestions: false,
    questionsPer: 'order',
    review: 'none',
    checkoutMode: 'buy',
    shipping: { countries: MADE_UP_SHIPS_TO },
    afterRefund: 'keep',
  },
};

/** The item type of a download (#779), as the owner sets it up in Buildbase. */
export const DOWNLOAD_ITEM_TYPE = {
  key: 'download',
  name: 'Download',
  description: '',
  version: 1,
  definition: {
    key: 'download',
    name: 'Download',
    sellers: ['user', 'workspace'],
    pricing: { modes: ['fixed', 'pwyw'], currencies: ['usd'] },
    maxVariants: 1,
    stock: { modes: ['none'], perBuyerLimit: false },
    benefits: ['file', 'link', 'message'],
    fields: [],
    variantFields: [],
    questions: [],
    sellerQuestions: false,
    questionsPer: 'order',
    review: 'none',
    checkoutMode: 'buy',
    afterRefund: 'revoke',
  },
};

/** The item type of a call (#369), as the owner sets it up in Buildbase. */
export const CALL_ITEM_TYPE = {
  key: 'call',
  name: 'Call or session',
  description: '',
  version: 1,
  definition: {
    key: 'call',
    name: 'Call or session',
    sellers: ['user', 'workspace'],
    pricing: { modes: ['fixed', 'free'], currencies: ['usd'] },
    maxVariants: 1,
    stock: { modes: ['none'], perBuyerLimit: false },
    benefits: ['link', 'message'],
    fields: [],
    variantFields: [],
    questions: [],
    sellerQuestions: false,
    questionsPer: 'order',
    review: 'none',
    checkoutMode: 'booking',
    afterRefund: 'revoke',
  },
};

export const MADE_UP_FEE_RULES = {
  now: { percentBps: 400, fixed: [], minimum: [], maximum: [] },
  raised: { percentBps: 800, fixed: [], minimum: [], maximum: [] },
};

/** The states whose seller can sell (abilities.canSell). */
export const SELLING_STATES = ['ready', 'payouts_paused'];

/** The seller states a test can set, and the status Buildbase shows. */
export const SELLER_STATES = {
  none: null,
  onboarding: 'onboarding',
  ready: 'active',
  // Can sell, but Stripe has payouts off: the publish checks only warn.
  payouts_paused: 'active',
  restricted: 'restricted',
  paused: 'paused',
};

export const ITEM_STATES = ['on_sale', 'sold_out', 'removed'];
/** The link an item of content link gives. */
const MADE_UP_LINK = 'https://example.com/made-up';

/** What an item gives buyers (POST /e2e/item's content). */
export const ITEM_CONTENTS = [
  'file',
  'draft-file',
  'link',
  'message',
  'manual',
  'none',
];

/** The one file a paid order delivers. MADE UP. */
const MADE_UP_FILE = {
  name: 'test-wallpapers.zip',
  size: 1024,
  mimeType: 'application/zip',
};

const hex24 = (seed) =>
  createHash('sha256').update(seed).digest('hex').slice(0, 24);
const isHex24 = (id) => typeof id === 'string' && /^[a-f0-9]{24}$/.test(id);

/** A Buildbase commerce refusal. */
const refusal = (status, code, message, problems) => ({
  status,
  body: {
    error: true,
    message,
    code,
    ...(problems ? { problems } : {}),
  },
});

/**
 * The invoice a paid order downloads: a made-up one-page PDF, the same
 * bytes every time. MADE UP: no seller, buyer or amount is in it.
 */
/** An address as an order's link shows it later: `b•••@example.com`. */
const maskedEmail = (email) =>
  email ? email.replace(/^(.)[^@]*/, '$1•••') : null;

export const MADE_UP_INVOICE_PDF = [
  '%PDF-1.4',
  '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj',
  '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj',
  '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 200 100] >> endobj',
  'trailer << /Root 1 0 R >>',
  '%%EOF',
  '',
].join('\n');

/** A body that failed Buildbase's validate(). */
const invalid = (path, message) => ({
  status: 400,
  body: { error: true, success: false, path, message },
});

const GUEST_FIELDS = new Set([
  'variantId',
  'priceId',
  'optionValues',
  'quantity',
  'amount',
  'successUrl',
  'cancelUrl',
  'couponCode',
  'slotStart',
  'slotStarts',
  'referral',
  'shippingQuote',
  'buyerCountry',
  'gift',
  'seats',
  'buyerTaxId',
  'recoveryConsent',
  'name',
  'email',
  // The server route's own (#350): the buyer's address and its country.
  'buyerIp',
  'buyerIpCountry',
]);

/** What a newer Buildbase takes as well (`newer` in createSelling). */
const NEWER_GUEST_FIELDS = new Set([
  'metadata',
  'mayDiffer',
  'mailFrom',
  // No second free trial (#382).
  'skipTrial',
]);

/** A return URL Buildbase takes: https, or http on localhost. */
function allowedReturn(value) {
  if (typeof value !== 'string' || !value || value.length > 2000) return false;
  try {
    const url = new URL(value);
    return (
      url.protocol === 'https:' ||
      (url.protocol === 'http:' &&
        (url.hostname === 'localhost' || url.hostname === '127.0.0.1'))
    );
  } catch {
    return false;
  }
}

/**
 * The stand-in's selling state and routes. `host` is where the stand-in
 * runs, for the checkout page's address; `now` is for tests.
 *
 * @param {{
 *   host?: string,
 *   orgId?: string,
 *   apiToken?: string,
 *   shape?: 'storefront' | 'marketplace',
 *   newer?: boolean,
 *   now?: () => Date,
 * }} [options]
 */
export function createSelling({
  host = 'http://localhost:3101',
  orgId = STAND_IN_ORG,
  apiToken = `${STAND_IN_ORG}:e2e-not-a-key`,
  // Storefront: the creator is the seller of record (plan D1), so the
  // stand-in answers as an app set up that way.
  shape = 'storefront',
  // Buildbase with its next release: a checkout takes `metadata`,
  // `mayDiffer` and `mailFrom`, and a receipt can be sent again.
  newer = false,
  now = () => new Date(),
} = {}) {
  /** Workspace id -> seller state name. */
  const sellers = new Map();
  /** Item id -> { workspaceId, state, content, item }. */
  const items = new Map();
  /** Order id -> { workspaceId, token, order, successUrl, cancelUrl }. */
  const orders = new Map();
  /** Each workspace seller's invoice details (#799), as last saved. */
  const invoicing = new Map();
  /** Workspace id -> its shipping rates (#349), oldest first. */
  const rates = new Map();
  /** Workspace id -> its calendar and meeting links (#265). */
  const calendarSyncs = new Map();
  const calendarSyncOf = (workspaceId) => {
    if (!calendarSyncs.has(workspaceId))
      calendarSyncs.set(workspaceId, {
        available: { google: false, microsoft: false, zoom: false },
        connections: [],
        meeting: { provider: 'none', linkUrl: null },
      });
    return calendarSyncs.get(workspaceId);
  };
  /** Checkout and pause calls, oldest first. */
  const calls = [];
  /** Idempotency-Key -> what it asked, hashed, and the answer it got. */
  const presses = new Map();
  /** Seller and item reads (the app's publish checks), oldest first. */
  const reads = [];
  const off = { all: false, workspaces: new Set() };
  /** Buildbase asks sellers who they are (#1554): off until a test says. */
  const askDetails = { all: false, workspaces: new Set() };
  /** The seller details save answers 502, as Buildbase down would. */
  const detailsDown = { all: false, workspaces: new Set() };
  /** Workspace id -> who sells, and how many saves were taken (#1554). */
  const sellerDetails = new Map();
  /** Workspaces whose routes act as a platform before the selling release (#1553). */
  const oldPlatform = new Set();
  /** What stop-unsold answers a workspace, when a test says so. */
  const stops = new Map();
  const limited = { all: false, workspaces: new Set() };
  /** Buyer addresses whose guest checkouts answer 429, as Buildbase's. */
  const limitedAddresses = new Set();
  /** Workspaces where this visitor has too many payments open. */
  const paymentsOpen = new Set();
  /**
   * Free claims made, counted by item, variant and a hash of the email,
   * never the email.
   */
  const claims = new Map();
  /** Item id -> places taken by slot start (#370). */
  const taken = new Map();
  /** Workspace id -> the name of its fee rule in MADE_UP_FEE_RULES. */
  const feeRules = new Map();
  /** Workspace id -> its made-up yearly limit on the fee and year so far. */
  const feeYears = new Map();
  const iso = () => now().toISOString();

  const sellerId = (workspaceId) => hex24(`seller:${workspaceId}`);
  const sellerState = (workspaceId) => sellers.get(workspaceId) ?? 'none';
  const scoped = (flag, workspaceId) =>
    flag.all || (workspaceId !== undefined && flag.workspaces.has(workspaceId));

  /** The seller as items and orders show it. */
  const sellerRef = (workspaceId) => ({
    id: sellerId(workspaceId),
    subject: { type: 'workspace', id: workspaceId },
    displayName: 'Test seller',
  });

  /**
   * A paid order's file grant, as Buildbase's HoldingView has it: one
   * published release holding one made-up file.
   */
  const fileHolding = (kept) => ({
    _id: hex24(`grant:${kept.order._id}`),
    kind: 'file',
    state: 'available',
    title: 'Files',
    itemTitle: kept.order.lines[0].itemTitle,
    content: {
      releases: [
        {
          _id: hex24(`release:${kept.order.lines[0].itemId}`),
          version: '1',
          publishedAt: kept.order.paidAt ?? kept.order.createdAt,
          files: [
            {
              _id: hex24(`file:${kept.order.lines[0].itemId}`),
              ...MADE_UP_FILE,
            },
          ],
        },
      ],
      downloadsLeft: null,
    },
  });

  /**
   * A paid order's message grant (a tip's thank-you, #361): the item's
   * made-up message, with no title of its own.
   */
  const messageHolding = (kept) => ({
    _id: hex24(`grant:${kept.order._id}`),
    kind: 'message',
    state: 'available',
    title: '',
    itemTitle: kept.order.lines[0].itemTitle,
    content: { text: 'Made-up thanks.' },
  });

  /** A paid order's link grant (a call's fixed meeting link, #371). */
  const linkHolding = (kept) => ({
    _id: hex24(`grant:${kept.order._id}`),
    kind: 'link',
    state: 'available',
    title: 'Link',
    itemTitle: kept.order.lines[0].itemTitle,
    content: { url: MADE_UP_LINK },
  });

  /** What a member has: the page's members area, and its welcome. */
  const memberHoldings = (kept) => [
    {
      _id: hex24(`access:${kept.order._id}`),
      kind: 'access',
      state: 'available',
      title: '',
      itemTitle: kept.order.lines[0].itemTitle,
      resource: { type: 'levuche_members', id: kept.workspaceId },
    },
    {
      ...messageHolding(kept),
      content: { text: 'Welcome in.\n\nhttps://chat.example/made-up' },
    },
  ];

  /** What a paid order holds: by its item's content. */
  const holdingsOf = (kept) => {
    const content = items.get(kept.order.lines[0].itemId)?.content;
    if (content === 'membership')
      return memberships.live(kept.order._id) ? memberHoldings(kept) : [];
    if (content === 'message') return [messageHolding(kept)];
    if (content === 'link') return [linkHolding(kept)];
    return [fileHolding(kept)];
  };

  /** The workspace's seller account, null before it starts selling. */
  function sellerAccount(workspaceId) {
    const state = sellerState(workspaceId);
    if (state === 'none') return null;
    return {
      _id: sellerId(workspaceId),
      subject: { type: 'workspace', id: workspaceId },
      displayName: 'Test seller',
      country: 'US',
      shape: 'storefront',
      status: SELLER_STATES[state],
      // Stripe's own view: what the seller was before a pause.
      stripeStatus: state === 'paused' ? 'active' : SELLER_STATES[state],
      stripeAccountId: `acct_e2e${sellerId(workspaceId).slice(-8)}`,
      livemode: false,
      capabilities: {},
      requirements: {
        userDue: state === 'onboarding' ? 1 : 0,
        stripeDue: 0,
        pastDue: state === 'payouts_paused' ? 1 : 0,
        currentlyDue: state === 'onboarding' ? 1 : 0,
        deadline: null,
        descriptions: [],
      },
      disabledReason: null,
      // Null until it could first sell, and kept from then on.
      firstActiveAt: state === 'onboarding' ? null : '2026-01-02T00:00:00.000Z',
      pausedByOrg:
        state === 'paused'
          ? { at: '2026-01-03T00:00:00.000Z', reason: 'Made up.' }
          : null,
      createdAt: '2026-01-01T00:00:00.000Z',
      canSell: SELLING_STATES.includes(state),
      abilities: {
        canSell: SELLING_STATES.includes(state),
        canGetPaid: state === 'ready',
      },
      ...(state === 'payouts_paused'
        ? { payoutsDisabledReason: 'requirements.past_due' }
        : {}),
    };
  }

  /** An item's file series, named after the item. */
  const seriesOf = (itemId) => `series-${itemId.slice(-6)}`;

  /**
   * An item's benefits as its seller reads them (Benefit): what POST
   * /e2e/item's content says it gives.
   */
  function sellerBenefits(itemId, content) {
    if (content === 'file' || content === 'draft-file')
      return [
        {
          id: 'file',
          kind: 'file',
          title: 'Files',
          seriesId: seriesOf(itemId),
          updatePolicy: 'latest',
        },
      ];
    if (content === 'link')
      return [{ id: 'link', kind: 'link', url: MADE_UP_LINK }];
    if (content === 'message')
      return [{ id: 'message', kind: 'message', text: 'Made-up thanks.' }];
    if (content === 'membership')
      return [
        { id: 'members', kind: 'access' },
        { id: 'welcome', kind: 'message', text: 'Welcome in.' },
      ];
    // Work the seller does after the sale (#348).
    if (content === 'manual') return [{ id: 'work', kind: 'manual' }];
    return [];
  }

  /** An item as its seller reads it: without the buyer-only `restricted`. */
  function ownItemView(entry) {
    const item = { ...entry.item };
    delete item.restricted;
    return {
      ...item,
      status: entry.state === 'removed' ? 'archived' : item.status,
      benefits: entry.saved ?? sellerBenefits(item._id, entry.content),
      problems: [],
      createdAt: item.publishedAt ?? item.updatedAt,
    };
  }

  /**
   * Saves an item's content whole, as Buildbase does: a benefit the save
   * leaves out is gone (#1597). What Buildbase alone sets stays as it was.
   */
  function saveItem(entry, given) {
    const { item } = entry;
    entry.saved = given.benefits ?? [];
    entry.item = {
      ...given,
      _id: item._id,
      typeKey: item.typeKey,
      typeVersion: item.typeVersion,
      seller: item.seller,
      status: item.status,
      publishedAt: item.publishedAt,
      restricted: item.restricted,
      // Buyers see each benefit's kind and title only.
      benefits: entry.saved.map(({ id, kind, title }) =>
        title ? { id, kind, title } : { id, kind }
      ),
      updatedAt: iso(),
    };
  }

  /** The release a file item's series holds (ReleaseView). */
  function releaseOf(entry) {
    const id = entry.item._id;
    const published = entry.content === 'file';
    return {
      _id: hex24(`release:${id}`),
      seriesId: seriesOf(id),
      sellerId: sellerId(entry.workspaceId),
      version: '1',
      notes: null,
      status: published ? 'published' : 'draft',
      files: [
        {
          _id: hex24(`file:${id}`),
          ...MADE_UP_FILE,
          scan: 'clean',
        },
      ],
      publishedAt: published ? entry.item.publishedAt : null,
      createdAt: entry.item.publishedAt,
      updatedAt: entry.item.updatedAt,
    };
  }

  function price(amount, currency, pwyw) {
    if (pwyw)
      return {
        id: `${currency}-pwyw-${pwyw.minimum}-${pwyw.maximum ?? 'any'}`,
        currency,
        mode: 'pwyw',
        minimum: pwyw.minimum,
        // Left out when none is given, as Buildbase's contract has it.
        ...(pwyw.suggested === undefined ? {} : { suggested: pwyw.suggested }),
        maximum: pwyw.maximum ?? null,
      };
    return amount === 0
      ? { id: `${currency}-free`, currency, mode: 'free' }
      : { id: `${currency}-${amount}`, currency, mode: 'fixed', amount };
  }

  /** One shipping rate as Buildbase answers it (ShippingRateView). */
  const rateView = (workspaceId, given) => ({
    id: given.id ?? hex24(`rate:${randomBytes(8).toString('hex')}`),
    sellerId: sellerId(workspaceId),
    name: given.name,
    amount: given.amount,
    currency: (given.currency ?? 'usd').toLowerCase(),
    countries: given.countries ?? ['US'],
    minDays: given.minDays ?? null,
    maxDays: given.maxDays ?? null,
    freeOver: given.freeOver ?? null,
    pickup: given.pickup ?? false,
    basis: given.basis ?? 'flat',
    brackets: given.brackets ?? null,
    perItem: given.perItem ?? null,
  });

  /** A shipped product's sizes (#349), each a variant with its own price. */
  const sizesOf = (given, currency) =>
    given.map((one) => ({
      id: one.id,
      label: one.label ?? one.id,
      ...(one.optionValues ? { optionValues: one.optionValues } : {}),
      ...(one.weightGrams ? { weightGrams: one.weightGrams } : {}),
      prices: [price(one.amount, currency)],
      stock:
        one.stock === undefined
          ? { mode: 'none' }
          : { mode: 'counted', available: one.stock },
      ...(one.quantity ? { quantity: one.quantity } : {}),
      data: {},
    }));

  function makeItem(workspaceId, given) {
    const id = isHex24(given.id)
      ? given.id
      : hex24(`item:${workspaceId}:${randomBytes(8).toString('hex')}`);
    const currency = given.currency ?? 'usd';
    const at = iso();
    const typeKey =
      given.typeKey ??
      (given.service ? 'service' : undefined) ??
      (given.amount === 0 && !given.pwyw ? 'free-download' : 'download');
    const item = {
      _id: id,
      title: given.title ?? 'Test product',
      ...(given.summary ? { summary: given.summary } : {}),
      slug: `test-product-${id.slice(-6)}`,
      variants: [
        {
          id: 'default',
          prices: [price(given.amount ?? 1200, currency, given.pwyw)],
          stock: { mode: 'counted', available: given.stock ?? 50 },
          data: {},
        },
      ],
      data: {},
      // A free price is a free download, its own type (#365), unless a
      // test gives another.
      typeKey,
      typeVersion: 1,
      seller: sellerRef(workspaceId),
      status: 'published',
      publishedAt: at,
      updatedAt: at,
      benefits: [{ id: 'file', kind: 'file', title: 'Files' }],
      restricted: false,
    };
    // One claim per buyer on a new free download, as the app makes them
    // (#1279); changeItem sets or takes off another.
    if (typeKey === 'free-download') item.variants[0].stock.perBuyerLimit = 1;
    // A call is booked by time (#369): it has a calendar and no stock count.
    if (given.booking) {
      item.booking = given.booking;
      item.variants[0].stock = { mode: 'none' };
    }
    items.set(id, { workspaceId, state: 'on_sale', content: 'file', item });
    return id;
  }

  /** Makes an item a service (#348), or changes one. */
  function setService(entry, { days, tiers, questions }) {
    const { item } = entry;
    item.typeKey = 'service';
    if (tiers)
      item.variants = tiers.map((tier, at) => ({
        id: `package-${at + 1}`,
        ...(tier.label ? { label: tier.label } : {}),
        prices: [
          {
            ...price(tier.amount, tier.currency ?? 'usd'),
            ...(tier.deposit ? { deposit: { percentBps: tier.deposit } } : {}),
          },
        ],
        stock:
          tier.stock === undefined
            ? { mode: 'none' }
            : { mode: 'counted', available: tier.stock },
        data: {},
      }));
    if (days !== undefined) item.data = { delivery_days: days };
    if (questions) item.questions = questions;
  }

  /** Changes an item as POST /e2e/item asks. */
  function changeItem(entry, given) {
    const { item } = entry;
    if (given.options !== undefined) item.options = given.options;
    if (given.variants !== undefined)
      item.variants = sizesOf(given.variants, given.currency ?? 'usd');
    for (const [id, left] of Object.entries(given.stocks ?? {})) {
      const one = item.variants.find((each) => each.id === id);
      if (one) one.stock = { mode: 'counted', available: left };
    }
    if (given.service) setService(entry, given.service);
    if (given.membership) {
      item.typeKey = 'membership';
      item.options = membershipOptions(given.membership);
      item.variants = membershipVariants(
        given.membership,
        given.currency ?? 'usd',
        price
      );
      given.content ??= 'membership';
    }
    const variant = item.variants[0];
    if (given.title !== undefined) item.title = given.title;
    if (given.typeKey !== undefined) item.typeKey = given.typeKey;
    if (given.booking !== undefined) item.booking = given.booking;
    if (
      given.amount !== undefined ||
      given.currency !== undefined ||
      given.pwyw !== undefined
    ) {
      const was = variant.prices[0];
      // A price change retires the old price, as Buildbase does: it is
      // left out of the item and refused at checkout.
      variant.prices = [
        price(
          given.amount ?? was.amount ?? 0,
          given.currency ?? was.currency,
          given.pwyw
        ),
      ];
    }
    if (given.service && given.content === undefined) given.content = 'manual';
    if (given.content !== undefined) {
      entry.content = given.content;
      delete entry.saved;
      // Buyers see each benefit's kind and title only.
      item.benefits = sellerBenefits(item._id, given.content).map(
        ({ id, kind, title }) => (title ? { id, kind, title } : { id, kind })
      );
    }
    if (given.draft) {
      item.status = 'draft';
      item.publishedAt = null;
    }
    if (given.stock !== undefined) variant.stock.available = given.stock;
    if (given.perBuyerLimit === null) delete variant.stock.perBuyerLimit;
    else if (Number.isInteger(given.perBuyerLimit) && given.perBuyerLimit > 0)
      variant.stock.perBuyerLimit = given.perBuyerLimit;
    if (given.state !== undefined) {
      entry.state = given.state;
      if (given.state === 'sold_out') variant.stock.available = 0;
      if (given.state === 'on_sale' && variant.stock.available === 0)
        variant.stock.available = given.stock ?? 50;
    }
    item.updatedAt = iso();
  }

  /** Places taken on an item's times, by start; made when first asked. */
  function takenOf(id) {
    if (!taken.has(id)) taken.set(id, new Map());
    return taken.get(id);
  }

  /** Takes (or gives back, below 0) places on each slot of a run. */
  function takePlaces(id, run, places) {
    const held = takenOf(id);
    for (const start of run) held.set(start, (held.get(start) ?? 0) + places);
  }

  /** Why a checkout can't have its time, or the booking it would make. */
  function bookSlot(entry, variant, body, quantity) {
    const { booking, _id } = entry.item;
    const problem = (code, message) =>
      refusal(422, 'CHECKOUT_REFUSED', message, [
        { path: 'slotStart', code, message },
      ]);
    if (!booking)
      return body.slotStart === undefined
        ? {}
        : { refused: problem('slot_not_bookable', 'Not booked by time') };
    if (!body.slotStart)
      return { refused: problem('slot_required', 'Pick a time') };
    const slots = variant.bookingSlots ?? 1;
    const wrong = slotProblem(booking, body.slotStart, now(), { slots });
    if (wrong) return { refused: problem(wrong.code, wrong.message) };
    const run = slotRun(booking, body.slotStart, slots);
    const held = takenOf(_id);
    const seats = booking.seatsPerSlot ?? 1;
    if (run.some((start) => (held.get(start) ?? 0) + quantity > seats))
      return {
        refused: refusal(409, 'SLOT_UNAVAILABLE', 'That time is taken', [
          { path: 'slotStart', code: 'slot_full', message: 'No places left' },
        ]),
      };
    return {
      run,
      booked: {
        bookingId: hex24(`booking:${randomBytes(8).toString('hex')}`),
        start: run[0],
        end: slotEnd(booking, run[0], slots),
        timeZone: booking.timeZone,
      },
    };
  }

  /** An order's booking as its buyer reads it; undefined before it's paid. */
  function guestBooking(kept) {
    const line = kept.order.lines[0];
    const made = line.booking;
    if (!made || !['confirmed', 'cancelled'].includes(made.status))
      return undefined;
    const booking = {
      _id: made.bookingId,
      orderId: kept.order._id,
      lineKey: line.lineKey,
      itemId: line.itemId,
      itemTitle: line.itemTitle,
      variantId: line.variantId,
      variantLabel: line.variantLabel,
      seller: kept.order.seller,
      buyer: kept.order.buyer,
      start: made.start,
      end: made.end,
      timeZone: made.timeZone,
      seats: kept.quantity,
      status: made.status,
      rescheduled: kept.moves ?? 0,
      cancelledAt: kept.cancelledAt ?? null,
      cancelledBy: kept.cancelledAt ? 'buyer' : null,
      cancelReason: null,
      holdExpiresAt: null,
      calendarUrl: null,
      createdAt: kept.order.createdAt,
      updatedAt: kept.order.updatedAt,
    };
    const rules = items.get(line.itemId).item.booking;
    return {
      ...booking,
      actions: bookingActions(booking, rules, shape, now()),
    };
  }

  /** A guest's cancel or move of their booking, in Buildbase's order. */
  function changeBooking(kept, change, given) {
    const booking = guestBooking(kept);
    if (!booking) return refusal(404, 'BOOKING_NOT_FOUND', 'No such booking');
    const line = kept.order.lines[0];
    const { item } = items.get(line.itemId);
    const variant = item.variants.find((one) => one.id === line.variantId);
    const to = change === 'reschedule' ? given?.slotStart : undefined;
    if (change === 'reschedule' && typeof to !== 'string')
      return invalid('slotStart', 'slotStart is required');
    const problem =
      bookingChangeProblem(
        booking,
        item.booking,
        change,
        'buyer',
        shape,
        now(),
        {
          to,
        }
      ) ??
      (to &&
        slotProblem(item.booking, to, now(), {
          slots: variant.bookingSlots ?? 1,
        }));
    if (problem)
      return refusal(422, 'BOOKING_CHANGE_REFUSED', problem.message, [problem]);
    if (change === 'cancel') {
      takePlaces(item._id, kept.run, -kept.quantity);
      line.booking.status = 'cancelled';
      kept.cancelledAt = iso();
      const amount = booking.actions.refund === 'full' ? kept.order.total : 0;
      if (amount) {
        kept.order.refunded = amount;
        kept.order.paymentStatus = 'refunded';
      }
      return {
        status: 200,
        body: {
          booking: guestBooking(kept),
          refund: amount
            ? { id: hex24(`refund:${kept.order._id}`), amount }
            : null,
        },
      };
    }
    const run = slotRun(item.booking, to, variant.bookingSlots ?? 1);
    const held = takenOf(item._id);
    const seats = item.booking.seatsPerSlot ?? 1;
    if (run.some((start) => (held.get(start) ?? 0) + kept.quantity > seats))
      return refusal(409, 'SLOT_UNAVAILABLE', 'That time is taken', [
        { path: 'slotStart', code: 'slot_full', message: 'No places left' },
      ]);
    takePlaces(item._id, run, kept.quantity);
    takePlaces(item._id, kept.run, -kept.quantity);
    kept.run = run;
    kept.moves = (kept.moves ?? 0) + 1;
    line.booking.start = run[0];
    line.booking.end = slotEnd(item.booking, run[0], variant.bookingSlots ?? 1);
    return { status: 200, body: guestBooking(kept) };
  }

  /** Sellers' discount codes (#263), which a checkout may bring. */
  const coupons = createCoupons({
    now,
    refusal,
    invalid,
    itemOf: (id) => items.get(id),
    sellerId,
  });

  /** Memberships (#346): what an order of one starts. */
  const memberships = createMemberships({
    now,
    apiToken,
    refusal,
    itemOf: (id) => items.get(id),
  });

  function log(entry) {
    calls.push({ at: iso(), ...entry });
  }

  function newOrder(
    workspaceId,
    entry,
    variant,
    chosen,
    quantity,
    buyer,
    paid
  ) {
    const amount =
      chosen.mode === 'free'
        ? 0
        : chosen.mode === 'pwyw'
          ? paid
          : chosen.amount;
    const at = now();
    const free = chosen.mode === 'free';
    const subtotal = amount * quantity;
    const ships = entry.item.typeKey === SHIPPED_ITEM_TYPE.key;
    return {
      _id: hex24(`order:${randomBytes(8).toString('hex')}`),
      checkout: free ? 'complete' : 'open',
      paymentStatus: free ? 'paid' : 'unpaid',
      buyer: { type: 'guest', id: null, email: buyer.email, name: buyer.name },
      seller: sellerRef(workspaceId),
      shape,
      currency: chosen.currency,
      subtotal,
      discount: 0,
      tax: 0,
      total: subtotal,
      ...(ships ? { shipping: 0, shippingRate: null, shipments: [] } : {}),
      coupon: null,
      lines: [
        {
          lineKey: '1',
          itemId: entry.item._id,
          itemTitle: entry.item.title,
          typeKey: entry.item.typeKey,
          typeVersion: entry.item.typeVersion,
          variantId: variant.id,
          variantLabel: variant.label ?? null,
          priceId: chosen.id,
          priceMode: chosen.mode,
          unitAmount: amount,
          quantity,
          subtotal,
          discount: 0,
          tax: 0,
          total: subtotal,
          fulfilment: ships ? 'due' : 'not_required',
          refunded: 0,
          fulfilledAt: null,
          fulfilmentNote: null,
          ...(ships ? { ships: true } : {}),
          ...(entry.item.options && variant.optionValues
            ? {
                options: entry.item.options.map((axis) => ({
                  axisId: axis.id,
                  axisName: axis.name,
                  valueId: variant.optionValues[axis.id],
                  valueLabel: axis.values.find(
                    (one) => one.id === variant.optionValues[axis.id]
                  )?.label,
                })),
              }
            : {}),
        },
      ],
      refunded: 0,
      refunds: [],
      dispute: null,
      expiresAt: free
        ? null
        : new Date(at.getTime() + 30 * 60 * 1000).toISOString(),
      paidAt: free ? at.toISOString() : null,
      subscriptionId: null,
      cartId: null,
      createdAt: at.toISOString(),
      updatedAt: at.toISOString(),
    };
  }

  /** A price with a deposit as the order's two parts, none paid yet. */
  function depositParts(order, chosen) {
    if (!chosen.deposit) return;
    const first = Math.round((order.total * chosen.deposit.percentBps) / 10000);
    const part = (index, amount) => ({
      index,
      amount,
      status: 'due',
      label: null,
      dueAt: null,
      paidAt: null,
      failedAt: null,
      failureCode: null,
      graceUntil: null,
    });
    order.partPlan = {
      kind: 'deposit',
      percentBps: chosen.deposit.percentBps,
    };
    order.parts = [part(0, first), part(1, order.total - first)];
  }

  /** The part a deposit order's checkout page is for, or null. */
  const openPart = ({ order, payingPart }) =>
    order.parts ? order.parts[payingPart ?? 0] : null;

  /** Marks a part paid, and the order as its parts now stand. */
  function payPart(order, index) {
    const part = order.parts[index];
    part.status = 'paid';
    part.paidAt = iso();
    part.failedAt = null;
    part.failureCode = null;
    const all = order.parts.every((one) => one.status === 'paid');
    order.paymentStatus = all ? 'paid' : 'partially_paid';
    if (all) order.paidAt = iso();
  }

  /** A guest's checkout, as Buildbase checks it, in Buildbase's order. */
  function guestCheckout(id, body) {
    if (!isHex24(id)) return invalid('id', 'Not a valid id');
    if (typeof body !== 'object' || body === null || Array.isArray(body))
      return invalid('', 'Expected an object');
    for (const key of Object.keys(body))
      if (!GUEST_FIELDS.has(key) && !(newer && NEWER_GUEST_FIELDS.has(key)))
        return invalid(key, `${key} is not allowed`);
    for (const key of ['successUrl', 'cancelUrl', 'name', 'email', 'buyerIp'])
      if (typeof body[key] !== 'string' || !body[key])
        return invalid(key, `${key} is required`);
    if (!allowedReturn(body.successUrl) || !allowedReturn(body.cancelUrl))
      return invalid('successUrl', 'That return URL is not allowed');
    const quantity = body.quantity ?? 1;
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100)
      return invalid('quantity', 'quantity must be 1 to 100');

    const entry = items.get(id);
    const workspaceId = entry?.workspaceId;
    if (scoped(off, workspaceId))
      return refusal(503, 'SELLING_UNAVAILABLE', 'Selling is switched off');
    if (scoped(limited, workspaceId) || limitedAddresses.has(body.buyerIp))
      return refusal(
        429,
        'GUEST_CHECKOUT_LIMITED',
        'Too many guest checkouts, try again later'
      );
    if (paymentsOpen.has(workspaceId))
      return refusal(
        429,
        'TOO_MANY_OPEN_CHECKOUTS',
        'Finish one of your open checkouts, or wait a few minutes, before starting another.'
      );
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email))
      return refusal(422, 'CHECKOUT_REFUSED', 'That email is not valid', [
        { path: 'email', code: 'invalid', message: 'Not a valid email' },
      ]);
    if (!entry || entry.state === 'removed')
      return refusal(404, 'ITEM_NOT_FOUND', 'No such item');
    if (!SELLING_STATES.includes(sellerState(entry.workspaceId)))
      return refusal(409, 'SELLER_CANNOT_SELL', 'This seller cannot sell now');

    const variant = body.variantId
      ? entry.item.variants.find((one) => one.id === body.variantId)
      : entry.item.variants[0];
    if (!variant)
      return refusal(422, 'CHECKOUT_REFUSED', 'No such variant', [
        { path: 'variantId', code: 'unknown', message: 'No such variant' },
      ]);
    const chosen = body.priceId
      ? variant.prices.find((one) => one.id === body.priceId)
      : variant.prices[0];
    if (!chosen)
      return refusal(422, 'CHECKOUT_REFUSED', 'That price is not on offer', [
        { path: 'priceId', code: 'unknown', message: 'No such price' },
      ]);
    if (
      body.amount !== undefined &&
      chosen.mode === 'fixed' &&
      body.amount !== chosen.amount
    )
      return refusal(422, 'CHECKOUT_REFUSED', 'The amount does not match', [
        { path: 'amount', code: 'mismatch', message: 'Not the price' },
      ]);
    // Pay what you want: the buyer's amount, within the price's least and
    // most, as Buildbase checks it.
    if (
      chosen.mode === 'pwyw' &&
      (!Number.isInteger(body.amount) ||
        body.amount < chosen.minimum ||
        (chosen.maximum !== null && body.amount > chosen.maximum))
    )
      return refusal(422, 'CHECKOUT_REFUSED', 'The amount is out of range', [
        { path: 'amount', code: 'out_of_range', message: 'Out of range' },
      ]);
    const counted = variant.stock.mode === 'counted';
    if (
      entry.state === 'sold_out' ||
      (counted && variant.stock.available < quantity)
    )
      return refusal(409, 'OUT_OF_STOCK', 'Sold out');
    const ships = entry.item.typeKey === SHIPPED_ITEM_TYPE.key;
    const rate = ships
      ? (rates.get(entry.workspaceId) ?? []).find(
          (one) =>
            one.currency === chosen.currency &&
            one.countries.includes(body.buyerCountry)
        )
      : null;
    if (ships && !rate)
      return refusal(422, 'CHECKOUT_REFUSED', 'Nothing ships there', [
        { path: 'items', code: 'shipping_no_rate', message: 'No rate fits' },
      ]);
    const most = variant.quantity?.max ?? 1;
    if (ships && quantity > most)
      return refusal(422, 'CHECKOUT_REFUSED', 'Too many', [
        { path: 'quantity', code: 'invalid_quantity', message: 'Too many' },
      ]);
    const claim =
      chosen.mode === 'free'
        ? `${id}:${variant.id}:${createHash('sha256')
            .update(body.email.trim().toLowerCase())
            .digest('hex')}`
        : null;
    const limit = variant.stock.perBuyerLimit;
    if (claim && limit && (claims.get(claim) ?? 0) >= limit)
      return refusal(422, 'CHECKOUT_REFUSED', 'Already claimed', [
        {
          path: 'variantId',
          code: CLAIMED_AGAIN_PROBLEM,
          message: 'This buyer already claimed it',
        },
      ]);
    const slot = bookSlot(entry, variant, body, quantity);
    if (slot.refused) return slot.refused;
    if (claim) claims.set(claim, (claims.get(claim) ?? 0) + 1);

    if (counted) variant.stock.available -= quantity;
    const order = newOrder(
      entry.workspaceId,
      entry,
      variant,
      chosen,
      quantity,
      {
        name: body.name,
        email: body.email,
      },
      body.amount
    );
    if (body.couponCode) {
      const refused = coupons.hold(
        body.couponCode,
        order,
        entry.workspaceId,
        body.email
      );
      if (refused) {
        if (counted) variant.stock.available += quantity;
        return refused;
      }
    }
    depositParts(order, chosen);
    memberships.open(order, chosen, body);
    // Work done by hand is owed until the seller marks it done.
    if (entry.content === 'manual') order.lines[0].fulfilment = 'due';
    if (slot.run) {
      takePlaces(id, slot.run, quantity);
      order.lines[0].booking = {
        ...slot.booked,
        status: order.checkout === 'open' ? 'held' : 'confirmed',
      };
    }
    const token = randomBytes(16).toString('hex');
    orders.set(order._id, {
      workspaceId: entry.workspaceId,
      token,
      order,
      successUrl: body.successUrl,
      cancelUrl: body.cancelUrl,
      quantity,
      rate,
      country: body.buyerCountry,
      run: slot.run ?? null,
    });
    const page = new URL('/item-checkout', host);
    page.searchParams.set('order', order._id);
    return {
      status: 200,
      body: { order, url: order.checkout === 'open' ? page.href : null, token },
    };
  }

  /** An order as its seller reads it: with the app's fee and their share. */
  function saleOf(kept) {
    const { percentBps } =
      MADE_UP_FEE_RULES[feeRules.get(kept.workspaceId) ?? 'now'] ??
      MADE_UP_FEE_RULES.now;
    const appFee = Math.round((kept.order.total * percentBps) / 10000);
    // Each refund gives its part of the fee back, as Buildbase does.
    const { refunded, total } = kept.order;
    const refunds = refunded
      ? [
          {
            id: hex24(`refund:${kept.order._id}`),
            amount: refunded,
            appFeeReturned: Math.floor((appFee * refunded) / total),
            status: 'succeeded',
            createdAt: iso(),
          },
        ]
      : [];
    // Sent back by the bank: kept as failed, and counted nowhere.
    if (kept.refundFailed)
      refunds.unshift({
        id: hex24(`refund-failed:${kept.order._id}`),
        amount: total,
        appFeeReturned: appFee,
        status: 'failed',
        createdAt: kept.refundFailed,
      });
    return { ...kept.order, appFee, sellerAmount: total - appFee, refunds };
  }

  /** Adds a parcel to an order, or moves its newest one (#400, #401). */
  function shipmentOf(kept, given) {
    const at = iso();
    const parcels = kept.order.shipments;
    let parcel = given.id
      ? parcels.find((one) => one.id === given.id)
      : given.carrier === undefined
        ? parcels.at(-1)
        : undefined;
    if (!parcel) {
      parcel = {
        id: hex24(`parcel:${randomBytes(8).toString('hex')}`),
        orderId: kept.order._id,
        lines:
          given.lines ??
          kept.order.lines.map(({ lineKey, quantity }) => ({
            lineKey,
            quantity,
          })),
        provider: 'manual',
        carrier: given.carrier ?? null,
        service: null,
        trackingNumber: given.trackingNumber ?? null,
        trackingUrl: given.trackingUrl ?? null,
        trackingLinkable: Boolean(given.linkable ?? given.trackingUrl),
        hasLabel: false,
        status: 'in_transit',
        events: [],
        cost: null,
        currency: null,
        direction: 'outbound',
        returnId: null,
        shippedAt: at,
        deliveredAt: null,
        createdAt: at,
        updatedAt: at,
      };
      parcels.push(parcel);
    }
    if (given.status) parcel.status = given.status;
    if (given.status === 'delivered') parcel.deliveredAt = at;
    // The order follows its parcels, as Buildbase moves it: on its way with
    // the first one sent or given a number, fulfilled once all arrived.
    for (const line of kept.order.lines) {
      const carried = (statuses) =>
        parcels
          .filter((one) => statuses(one.status))
          .flatMap((one) => one.lines)
          .filter((one) => one.lineKey === line.lineKey)
          .reduce((sum, one) => sum + one.quantity, 0);
      if (carried((status) => status === 'delivered') >= line.quantity)
        line.fulfilment = 'fulfilled';
      else if (
        line.fulfilment === 'due' &&
        (parcel.trackingNumber || parcel.status !== 'label_created')
      )
        line.fulfilment = 'in_progress';
      line.shipped = carried((status) => status !== 'cancelled');
    }
    parcel.updatedAt = at;
    kept.order.updatedAt = at;
    return parcel;
  }

  /** What the stand-in's /item-checkout page needs to show an order. */
  function checkoutPage(orderId) {
    const kept = orders.get(orderId);
    if (!kept || (kept.order.checkout !== 'open' && !kept.payingPart))
      return undefined;
    return {
      title: kept.order.lines[0].itemTitle,
      total: openPart(kept)?.amount ?? kept.order.total,
      currency: kept.order.currency,
      cancelUrl: kept.cancelUrl,
    };
  }

  /**
   * Who sold it, kept on the order as it is paid (#1554), while Buildbase
   * asks sellers for it and the workspace's seller gave a legal name:
   * later changes don't touch it.
   */
  function stampSeller(kept) {
    const given = sellerDetails.get(kept.workspaceId)?.details;
    if (!scoped(askDetails, kept.workspaceId) || !given?.legalName) return;
    kept.order.sellerAtSale = {
      displayName: kept.order.seller.displayName,
      legalName: given.legalName,
      address: given.address,
      country: 'US',
      region: null,
    };
  }

  /** Pay (or cancel) an open order on the stand-in's checkout page. */
  function finishCheckout(orderId, paid) {
    const kept = orders.get(orderId);
    if (!kept || (kept.order.checkout !== 'open' && !kept.payingPart))
      return undefined;
    const at = iso();
    coupons.ended(kept.order, paid);
    memberships.ended(kept.order, paid);
    const booked = kept.order.lines[0].booking;
    if (booked) booked.status = paid ? 'confirmed' : 'expired';
    if (kept.payingPart) {
      // The rest of a deposit: left, it can be paid again.
      if (paid) payPart(kept.order, kept.payingPart);
      delete kept.payingPart;
    } else if (paid && kept.order.parts) {
      kept.order.checkout = 'complete';
      payPart(kept.order, 0);
      stampSeller(kept);
    } else if (paid) {
      kept.order.checkout = 'complete';
      kept.order.paymentStatus = 'paid';
      kept.order.paidAt = at;
      stampSeller(kept);
      if (kept.rate) {
        const { id, name, amount } = kept.rate;
        kept.order.shippingRate = { rateId: id, name, amount };
        kept.order.shipping = amount;
        kept.order.total += amount;
        kept.order.shippingAddress = {
          ...MADE_UP_ADDRESS,
          country: kept.country,
        };
      }
    } else {
      kept.order.checkout = 'expired';
      // Stripe's page stays open when a buyer leaves it. This one ends, so
      // the same press starts another.
      for (const [key, { answer }] of presses)
        if (answer.body.order._id === orderId) presses.delete(key);
      const entry = items.get(kept.order.lines[0].itemId);
      const variant = entry?.item.variants.find(
        (one) => one.id === kept.order.lines[0].variantId
      );
      if (variant?.stock.mode === 'counted')
        variant.stock.available += kept.quantity;
      if (kept.run)
        takePlaces(kept.order.lines[0].itemId, kept.run, -kept.quantity);
    }
    kept.order.updatedAt = at;
    if (!paid) return kept.cancelUrl;
    // Buildbase adds the order and its token to the return address.
    const back = new URL(kept.successUrl);
    back.searchParams.set('order', orderId);
    back.searchParams.set('token', kept.token);
    return back.href;
  }

  /**
   * Answers a selling request, or undefined when it isn't one. `body` reads
   * the JSON body (only called for routes that take one); `headers` are
   * lower-case; `query` is the URL's search params; `member(workspaceId)`
   * answers undefined for a member who may view selling, or the refusal.
   *
   * @param {string} method
   * @param {string} path
   * @param {{
   *   headers?: Record<string, string | string[] | undefined>,
   *   body?: () => Promise<any>,
   *   query?: URLSearchParams,
   *   member?: (workspaceId: string) => { status: number, body: unknown } | undefined,
   *   manager?: (workspaceId: string) => { status: number, body: unknown } | undefined,
   * }} [options]
   * @returns {Promise<{
   *   status: number,
   *   body: any,
   *   headers?: Record<string, string>,
   * } | undefined>}
   */
  async function route(
    method,
    path,
    { headers = {}, body, query, member, manager } = {}
  ) {
    const read = async () => (body ? await body() : {});
    const params = query ?? new URLSearchParams();

    // A guest's order asked for by the app's server: the same routes, by the
    // org API key, the order's token and the visitor's own address.
    const asServer = '/api/v1/server/commerce/guest/orders/';
    if (path.startsWith(asServer)) {
      if (headers.authorization !== `Bearer ${apiToken}`)
        return { status: 401, body: 'Unauthorized' };
      if (!headers['x-buyer-ip'])
        return invalid('x-buyer-ip', 'must be the visitor’s address');
      path = `/api/v1/guest/${orgId}/orders/${path.slice(asServer.length)}`;
    }

    const coded = await coupons.route(method, path, {
      headers,
      query: params,
      read,
      member,
      manager,
    });
    if (coded) return coded;

    const renews = await memberships.route(method, path, {
      headers,
      query: params,
      read,
      member,
      manager,
    });
    if (renews) return renews;

    // Test helpers.
    if (path === '/e2e/seller') {
      if (method === 'GET') {
        const workspaceId = params.get('workspaceId') ?? '';
        return {
          status: 200,
          body: {
            workspaceId,
            state: sellerState(workspaceId),
            seller: sellerAccount(workspaceId),
          },
        };
      }
      if (method === 'POST') {
        const { workspaceId, state } = await read();
        if (!workspaceId || !(state in SELLER_STATES))
          return { status: 400, body: { message: 'workspaceId and state' } };
        sellers.set(workspaceId, state);
        return {
          status: 200,
          body: { workspaceId, state, seller: sellerAccount(workspaceId) },
        };
      }
    }
    if (method === 'POST' && path === '/e2e/item') {
      const given = await read();
      if (given.state !== undefined && !ITEM_STATES.includes(given.state))
        return { status: 400, body: { message: 'Unknown item state' } };
      if (given.content !== undefined && !ITEM_CONTENTS.includes(given.content))
        return { status: 400, body: { message: 'Unknown item content' } };
      let entry = isHex24(given.id) ? items.get(given.id) : undefined;
      if (!entry) {
        if (!given.workspaceId)
          return { status: 400, body: { message: 'workspaceId' } };
        entry = items.get(makeItem(given.workspaceId, given));
      }
      changeItem(entry, given);
      return { status: 200, body: { id: entry.item._id, item: entry.item } };
    }
    if (method === 'POST' && path === '/e2e/shipment') {
      const given = await read();
      const kept = orders.get(given.orderId);
      if (!kept?.order.shipments || kept.order.paymentStatus !== 'paid')
        return { status: 400, body: { message: 'A paid shipped order' } };
      return { status: 200, body: shipmentOf(kept, given) };
    }
    if (method === 'POST' && path === '/e2e/shipping') {
      const { workspaceId, rates: given } = await read();
      if (!workspaceId || !Array.isArray(given))
        return { status: 400, body: { message: 'workspaceId and rates' } };
      rates.set(
        workspaceId,
        given.map((one) => rateView(workspaceId, one))
      );
      return { status: 200, body: { docs: rates.get(workspaceId) } };
    }
    if (method === 'POST' && path === '/e2e/calendar-sync') {
      const { workspaceId, available, status } = await read();
      if (!workspaceId)
        return { status: 400, body: { message: 'workspaceId' } };
      const kept = calendarSyncOf(workspaceId);
      Object.assign(kept.available, available);
      if (status) for (const one of kept.connections) one.status = status;
      return { status: 200, body: kept };
    }
    if (method === 'POST' && path === '/e2e/take-slot') {
      const { id, slotStart } = await read();
      const booking = items.get(id)?.item.booking;
      const run = booking && slotRun(booking, slotStart);
      if (!run) return { status: 400, body: { message: 'id and slotStart' } };
      takePlaces(id, run, booking.seatsPerSlot ?? 1);
      return { status: 200, body: { success: true } };
    }
    if (method === 'POST' && path === '/e2e/order-link') {
      const { orderId, masked } = await read();
      const kept = orders.get(orderId);
      if (!kept) return { status: 400, body: { message: 'orderId' } };
      kept.masked = masked === true;
      return { status: 200, body: { success: true } };
    }
    if (method === 'POST' && path === '/e2e/booking-soon') {
      const { orderId, minutes } = await read();
      const booked = orders.get(orderId)?.order.lines[0].booking;
      if (!booked) return { status: 400, body: { message: 'orderId' } };
      const length = Date.parse(booked.end) - Date.parse(booked.start);
      const start = now().getTime() + minutes * 60_000;
      booked.start = new Date(start).toISOString();
      booked.end = new Date(start + length).toISOString();
      return { status: 200, body: { success: true } };
    }
    if (path === '/e2e/seller-details') {
      if (method === 'GET') {
        const workspaceId = params.get('workspaceId') ?? '';
        const kept = sellerDetails.get(workspaceId);
        return {
          status: 200,
          body: {
            asked: scoped(askDetails, workspaceId),
            details: kept?.details ?? null,
            saves: kept?.saves ?? 0,
          },
        };
      }
      if (method === 'POST') {
        const { on, down, workspaceId, details } = await read();
        const toggle = (flag, value) => {
          if (value === undefined) return;
          if (!workspaceId) flag.all = Boolean(value);
          else if (value) flag.workspaces.add(workspaceId);
          else flag.workspaces.delete(workspaceId);
        };
        toggle(askDetails, on);
        toggle(detailsDown, down);
        if (details && workspaceId)
          sellerDetails.set(workspaceId, {
            details: { business: null, address: null, ...details },
            saves: sellerDetails.get(workspaceId)?.saves ?? 0,
          });
        return { status: 200, body: { success: true } };
      }
    }
    if (method === 'POST' && path === '/e2e/selling-off') {
      const { off: on = true, workspaceId } = await read();
      if (!workspaceId) off.all = Boolean(on);
      else if (on) off.workspaces.add(workspaceId);
      else off.workspaces.delete(workspaceId);
      return { status: 200, body: { success: true } };
    }
    if (method === 'POST' && path === '/e2e/stop-unsold') {
      const { workspaceId, answer } = await read();
      if (!workspaceId || !['off', 'busy', 'sold'].includes(answer))
        return { status: 400, body: { message: 'workspaceId and answer' } };
      stops.set(workspaceId, answer);
      return { status: 200, body: { success: true } };
    }
    if (method === 'POST' && path === '/e2e/fee-rule') {
      const { workspaceId, rule } = await read();
      if (!workspaceId || !Object.hasOwn(MADE_UP_FEE_RULES, rule))
        return { status: 400, body: { message: 'workspaceId and rule' } };
      feeRules.set(workspaceId, rule);
      return { status: 200, body: { success: true } };
    }
    if (method === 'POST' && path === '/e2e/fee-year') {
      const { workspaceId, limit, paid = 0, endsAt = null } = await read();
      if (!workspaceId || !Number.isInteger(limit))
        return { status: 400, body: { message: 'workspaceId and limit' } };
      feeYears.set(workspaceId, {
        currency: 'usd',
        limit,
        paid,
        startsAt: endsAt ? '2026-01-02T00:00:00.000Z' : null,
        endsAt,
      });
      return { status: 200, body: { success: true } };
    }
    if (method === 'POST' && path === '/e2e/rate-limit') {
      const { on = true, workspaceId, buyerIp } = await read();
      if (typeof buyerIp === 'string' && buyerIp) {
        if (on) limitedAddresses.add(buyerIp);
        else limitedAddresses.delete(buyerIp);
      } else if (!workspaceId) limited.all = Boolean(on);
      else if (on) limited.workspaces.add(workspaceId);
      else limited.workspaces.delete(workspaceId);
      return { status: 200, body: { success: true } };
    }
    if (method === 'POST' && path === '/e2e/open-payments') {
      const { workspaceId, on = true } = await read();
      if (!workspaceId)
        return { status: 400, body: { message: 'workspaceId' } };
      if (on) paymentsOpen.add(workspaceId);
      else paymentsOpen.delete(workspaceId);
      return { status: 200, body: { success: true } };
    }
    if (method === 'POST' && path === '/e2e/old-platform') {
      const { workspaceId, on } = await read();
      if (on) oldPlatform.add(workspaceId);
      else oldPlatform.delete(workspaceId);
      return { status: 200, body: { success: true } };
    }
    if (method === 'POST' && path === '/e2e/order') {
      const {
        orderId,
        rest,
        refunded,
        refuseCharge,
        refundedBy,
        refundFailed,
        receiptSends,
        receiptDown,
      } = await read();
      const kept = orders.get(orderId);
      if (!kept) return { status: 404, body: { success: false } };
      if (refuseCharge !== undefined) kept.refuseCharge = refuseCharge;
      if (receiptDown !== undefined) kept.receiptDown = receiptDown;
      if (receiptSends !== undefined)
        kept.receiptSends = Array.from({ length: receiptSends }, () =>
          new Date(Date.now() - 3600_000).toISOString()
        );
      if (refundedBy) {
        // Somebody else, in another tab, as a refund in Buildbase's own
        // screens would: the order's total refunded goes up.
        kept.order.refunded = Math.min(
          (kept.order.refunded ?? 0) + refundedBy,
          kept.order.total
        );
        kept.order.paymentStatus =
          kept.order.refunded >= kept.order.total
            ? 'refunded'
            : 'partially_refunded';
      }
      if (refundFailed) {
        kept.refundFailed = iso();
        kept.order.refunded = 0;
        kept.order.paymentStatus = 'paid';
      }
      if (rest === 'paid') payPart(kept.order, 1);
      if (rest === 'failed')
        Object.assign(kept.order.parts[1], {
          status: 'failed',
          failedAt: iso(),
          failureCode: 'card_declined',
        });
      if (refunded) {
        kept.order.paymentStatus = 'refunded';
        kept.order.refunded = kept.order.parts
          ? kept.order.parts
              .filter((one) => one.status === 'paid')
              .reduce((all, one) => all + one.amount, 0)
          : kept.order.total;
      }
      return { status: 200, body: { success: true } };
    }
    if (method === 'GET' && path === '/e2e/reads') {
      const workspaceId = params.get('workspaceId');
      return {
        status: 200,
        body: workspaceId
          ? reads.filter((one) => one.workspaceId === workspaceId)
          : reads,
      };
    }
    if (method === 'GET' && path === '/e2e/receipts') {
      const workspaceId = params.get('workspaceId');
      const receipts = [];
      for (const [orderId, kept] of orders) {
        if (workspaceId && kept.workspaceId !== workspaceId) continue;
        if (!['paid', 'partially_paid'].includes(kept.order.paymentStatus))
          continue;
        const link = new URL(kept.successUrl);
        link.searchParams.set('order', orderId);
        link.searchParams.set('token', kept.token);
        receipts.push({ orderId, link: link.href });
      }
      return { status: 200, body: receipts };
    }
    if (method === 'GET' && path === '/e2e/calls') {
      const workspaceId = params.get('workspaceId');
      return {
        status: 200,
        body: workspaceId
          ? calls.filter((call) => call.workspaceId === workspaceId)
          : calls,
      };
    }

    // Buildbase's routes.
    const [, itemId] = path.match(/^\/api\/v1\/public\/items\/([^/]+)$/) ?? [];
    if (itemId && method === 'GET') {
      if (!headers['x-session-id'] && !headers.authorization)
        return { status: 401, body: 'Unauthorized' };
      if (!isHex24(itemId)) return invalid('id', 'Not a valid id');
      const entry = items.get(itemId);
      reads.push({
        at: iso(),
        kind: 'item',
        workspaceId: entry?.workspaceId ?? null,
      });
      if (scoped(off, entry?.workspaceId))
        return refusal(503, 'SELLING_UNAVAILABLE', 'Selling is switched off');
      // Only its seller reads a draft.
      if (!entry || entry.state === 'removed' || entry.item.status === 'draft')
        return refusal(404, 'ITEM_NOT_FOUND', 'No such item');
      return { status: 200, body: entry.item };
    }

    const [, timesItem] =
      path.match(/^\/api\/v1\/public\/items\/([^/]+)\/slots$/) ?? [];
    if (timesItem && method === 'GET') {
      if (!headers['x-session-id'])
        return { status: 401, body: 'Unauthorized' };
      if (!isHex24(timesItem)) return invalid('id', 'Not a valid id');
      const entry = items.get(timesItem);
      if (scoped(off, entry?.workspaceId))
        return refusal(503, 'SELLING_UNAVAILABLE', 'Selling is switched off');
      if (!entry || entry.state === 'removed')
        return refusal(404, 'ITEM_NOT_FOUND', 'No such item');
      const refused = (code, path_ = '') =>
        refusal(422, 'CHECKOUT_REFUSED', code, [
          { path: path_, code, message: code },
        ]);
      const { booking } = entry.item;
      if (!booking) return refused('slot_not_bookable');
      const variantId = params.get('variantId');
      const variant = variantId
        ? entry.item.variants.find((one) => one.id === variantId)
        : undefined;
      if (variantId && !variant) return refused('unknown_variant', 'variantId');
      const start = new Date(params.get('from') ?? now());
      const asked = new Date(
        params.get('to') ?? start.getTime() + 14 * 86_400_000
      );
      if (!(asked > start)) return refused('invalid_range', 'from');
      const to = new Date(
        Math.min(asked.getTime(), start.getTime() + 31 * 86_400_000)
      );
      const slots = variant?.bookingSlots ?? 1;
      return {
        status: 200,
        body: {
          itemId: timesItem,
          variantId: variantId ?? null,
          bookingSlots: slots,
          timeZone: booking.timeZone,
          slotMinutes: booking.slotMinutes,
          calendarId: null,
          from: start.toISOString(),
          to: to.toISOString(),
          slots: availableSlots(booking, takenOf(timesItem), start, to, now(), {
            slots,
          }),
        },
      };
    }

    const [, checkoutItem] =
      path.match(
        /^\/api\/v1\/server\/commerce\/guest\/items\/([^/]+)\/checkout$/
      ) ?? [];
    if (checkoutItem && method === 'POST') {
      // The org API key only, as Buildbase's server routes take.
      const token = (headers.authorization ?? '').replace(/^Bearer /, '');
      if (token !== apiToken) return { status: 401, body: 'Unauthorized' };
      const given = await read();
      const key = headers['idempotency-key'];
      const same = Object.entries(given ?? {})
        .filter(([field]) => !(newer && given.mayDiffer?.includes(field)))
        .sort(([a], [b]) => (a < b ? -1 : 1));
      const hash = createHash('sha256')
        .update(JSON.stringify([path, same]))
        .digest('hex');
      const before = key ? presses.get(key) : undefined;
      if (before)
        return before.hash === hash
          ? { ...before.answer, headers: { 'Idempotent-Replayed': 'true' } }
          : refusal(
              422,
              'IDEMPOTENCY_KEY_REUSED',
              'This Idempotency-Key was used with a different request'
            );
      const answer = guestCheckout(checkoutItem, given);
      // As it was sent: what happens to the order later doesn't change it.
      if (key && answer.status === 200)
        presses.set(key, { hash, answer: structuredClone(answer) });
      // What was asked, without the buyer's name, email and address.
      const asked = Object.fromEntries(
        Object.entries(
          typeof given === 'object' && given !== null ? given : {}
        ).filter(([key]) => !['name', 'email', 'buyerIp'].includes(key))
      );
      log({
        kind: 'checkout',
        workspaceId: items.get(checkoutItem)?.workspaceId ?? null,
        itemId: checkoutItem,
        asked,
        status: answer.status,
        code: answer.body?.code ?? null,
        orderId: answer.body?.order?._id ?? null,
      });
      return answer;
    }

    // The same answer whether or not the address bought anything.
    if (
      newer &&
      method === 'POST' &&
      path === '/api/v1/server/commerce/buyers/resend-receipts'
    ) {
      const token = (headers.authorization ?? '').replace(/^Bearer /, '');
      if (token !== apiToken) return { status: 401, body: 'Unauthorized' };
      log({ kind: 'resend-receipts', workspaceId: null, asked: await read() });
      return { status: 202, body: { ok: true } };
    }

    const [, orderOrg, orderId] =
      path.match(/^\/api\/v1\/guest\/([^/]+)\/orders\/([^/]+)$/) ?? [];
    if (orderId && method === 'GET') {
      if (!isHex24(orderId)) return invalid('id', 'Not a valid id');
      const kept = orders.get(orderId);
      if (kept && scoped(off, kept.workspaceId))
        return refusal(503, 'SELLING_UNAVAILABLE', 'Selling is switched off');
      if (
        orderOrg !== orgId ||
        !kept ||
        headers['x-order-token'] !== kept.token
      )
        return refusal(404, 'ORDER_NOT_FOUND', 'No such order');
      const paid = ['paid', 'partially_paid'].includes(
        kept.order.paymentStatus
      );
      return {
        status: 200,
        // The order, with its holdings beside it, as Buildbase answers.
        body: {
          order: kept.masked
            ? {
                ...kept.order,
                buyer: {
                  ...kept.order.buyer,
                  name: null,
                  email: maskedEmail(kept.order.buyer.email),
                },
              }
            : kept.order,
          holdings: paid ? holdingsOf(kept) : [],
          subscription: memberships.of(kept.order._id),
        },
      };
    }

    const [, partOrg, partOrder, partIndex] =
      path.match(
        /^\/api\/v1\/guest\/([^/]+)\/orders\/([^/]+)\/parts\/(\d+)\/pay$/
      ) ?? [];
    if (partOrder && method === 'POST') {
      if (!isHex24(partOrder)) return invalid('id', 'Not a valid id');
      const kept = orders.get(partOrder);
      if (partOrg !== orgId || !kept || headers['x-order-token'] !== kept.token)
        return refusal(404, 'ORDER_NOT_FOUND', 'No such order');
      // A deposit's rest is the seller's to ask for; the buyer pays it
      // themselves only once the card they left was refused.
      if (kept.order.parts?.[partIndex]?.status !== 'failed')
        return refusal(409, 'PART_REFUSED', 'That part cannot be paid now');
      kept.payingPart = Number(partIndex);
      const partPage = new URL('/item-checkout', host);
      partPage.searchParams.set('order', partOrder);
      return { status: 200, body: { order: kept.order, url: partPage.href } };
    }

    const [, bookingOrg, bookingOrder, change] =
      path.match(
        /^\/api\/v1\/guest\/([^/]+)\/orders\/([^/]+)\/booking(?:\/(cancel|reschedule))?$/
      ) ?? [];
    if (bookingOrder && method === (change ? 'POST' : 'GET')) {
      if (!isHex24(bookingOrder)) return invalid('id', 'Not a valid id');
      const kept = orders.get(bookingOrder);
      const booking =
        bookingOrg === orgId && kept && headers['x-order-token'] === kept.token
          ? guestBooking(kept)
          : undefined;
      if (!booking) return refusal(404, 'BOOKING_NOT_FOUND', 'No such booking');
      return change
        ? changeBooking(kept, change, await read())
        : { status: 200, body: booking };
    }

    const [, downloadOrg, downloadOrder] =
      path.match(/^\/api\/v1\/guest\/([^/]+)\/orders\/([^/]+)\/downloads$/) ??
      [];
    if (downloadOrder && method === 'POST') {
      if (!isHex24(downloadOrder)) return invalid('id', 'Not a valid id');
      const kept = orders.get(downloadOrder);
      if (
        downloadOrg !== orgId ||
        !kept ||
        headers['x-order-token'] !== kept.token
      )
        return refusal(404, 'ORDER_NOT_FOUND', 'No such order');
      const asked = await read();
      const holding =
        kept.order.paymentStatus === 'paid' ? fileHolding(kept) : null;
      const file = holding?.content.releases[0].files[0];
      if (
        !holding ||
        asked?.grantId !== holding._id ||
        asked?.fileId !== file?._id
      )
        return refusal(404, 'FILE_NOT_FOUND', 'No such file');
      const link = new URL(`/api/v1/downloads/${orgId}`, host);
      link.searchParams.set('file', file._id);
      return {
        status: 200,
        body: {
          url: link.href,
          expiresAt: new Date(now().getTime() + 5 * 60 * 1000).toISOString(),
        },
      };
    }

    const [, invoiceOrg, invoiceOrder] =
      path.match(
        /^\/api\/v1\/guest\/([^/]+)\/orders\/([^/]+)\/invoice\.pdf$/
      ) ?? [];
    if (invoiceOrder && method === 'GET') {
      if (!isHex24(invoiceOrder)) return invalid('id', 'Not a valid id');
      const kept = orders.get(invoiceOrder);
      if (
        invoiceOrg !== orgId ||
        !kept ||
        headers['x-order-token'] !== kept.token ||
        kept.order.paymentStatus !== 'paid'
      )
        return {
          status: 404,
          body: { success: false, message: 'No such order' },
        };
      if (kept.masked) return refusal(403, 'INVOICE_BY_EMAIL', 'Sent by email');
      // Issued on the first download and kept on the order.
      kept.order.invoice ??= {
        number: `INV-${kept.order._id.slice(-6).toUpperCase()}`,
        issuedAt: iso(),
      };
      return {
        status: 200,
        type: 'application/pdf',
        body: MADE_UP_INVOICE_PDF,
      };
    }
    const [, sendOrg, sendOrder] =
      path.match(
        /^\/api\/v1\/guest\/([^/]+)\/orders\/([^/]+)\/invoice\/send$/
      ) ?? [];
    if (sendOrder && method === 'POST') {
      if (!isHex24(sendOrder)) return invalid('id', 'Not a valid id');
      const kept = orders.get(sendOrder);
      if (
        sendOrg !== orgId ||
        !kept ||
        headers['x-order-token'] !== kept.token ||
        kept.order.paymentStatus !== 'paid'
      )
        return refusal(404, 'ORDER_NOT_FOUND', 'No such order');
      if (kept.invoiceSent)
        return refusal(429, 'RECEIPT_LIMITED', 'Sent a moment ago');
      kept.invoiceSent = true;
      return {
        status: 200,
        body: { sentTo: maskedEmail(kept.order.buyer.email) },
      };
    }
    if (method === 'GET' && path === `/api/v1/downloads/${orgId}`)
      return { status: 200, body: { file: MADE_UP_FILE.name } };

    const [, sellingWorkspace] =
      path.match(/^\/api\/v1\/public\/workspaces\/([^/]+)\/selling$/) ?? [];
    if (sellingWorkspace && method === 'GET') {
      reads.push({ at: iso(), kind: 'seller', workspaceId: sellingWorkspace });
      const refused = member?.(sellingWorkspace);
      if (refused) return refused;
      const account = sellerAccount(sellingWorkspace);
      const feeYear = feeYears.get(sellingWorkspace);
      return {
        status: 200,
        body: {
          seller: account && feeYear ? { ...account, feeYear } : account,
          selling: {
            enabled: !scoped(off, sellingWorkspace),
            shape,
            feeRule: MADE_UP_FEE_RULES[feeRules.get(sellingWorkspace) ?? 'now'],
            ...(feeYear
              ? { feeYearlyLimit: { currency: 'usd', amount: feeYear.limit } }
              : {}),
            ...(scoped(askDetails, sellingWorkspace)
              ? { needsSellerDetails: true }
              : {}),
          },
        },
      };
    }

    // Asked before a page is deleted: its open checkouts end, unless it sold.
    const [, stopWorkspace] =
      path.match(
        /^\/api\/v1\/public\/workspaces\/([^/]+)\/selling\/stop-unsold$/
      ) ?? [];
    if (stopWorkspace && method === 'POST') {
      const refused = member?.(stopWorkspace);
      if (refused) return refused;
      log({ kind: 'stop-unsold', workspaceId: stopWorkspace });
      const own = [...orders.values()].filter(
        (kept) => kept.workspaceId === stopWorkspace
      );
      const sold = own.some((kept) => kept.order.paymentStatus !== 'unpaid');
      const answer = stops.get(stopWorkspace) ?? (sold ? 'sold' : 'ended');
      if (answer === 'off')
        return { status: 404, body: { success: false, message: 'Not found' } };
      if (answer === 'busy')
        return {
          status: 502,
          body: {
            error: true,
            message: 'Stripe didn’t answer',
            code: 'STRIPE_ERROR',
          },
        };
      if (answer === 'sold')
        return {
          status: 409,
          body: {
            error: true,
            message: 'This workspace has orders',
            code: 'SELLER_HAS_ORDERS',
          },
        };
      const open = own.filter((kept) => kept.order.checkout === 'open');
      for (const { order } of open) order.checkout = 'expired';
      return { status: 200, body: { sold: false, ended: open.length } };
    }

    // #1554: who sells by law, as SellingApi.saveSellerDetails sends it.
    // Never logged but by workspace: the details are personal data.
    const [, detailsWorkspace] =
      path.match(
        /^\/api\/v1\/public\/workspaces\/([^/]+)\/selling\/contact$/
      ) ?? [];
    if (detailsWorkspace && method === 'PUT') {
      const refused = (manager ?? member)?.(detailsWorkspace);
      if (refused) return refused;
      if (
        !scoped(askDetails, detailsWorkspace) ||
        sellerState(detailsWorkspace) === 'none'
      )
        return {
          status: 404,
          body: {
            error: true,
            message: 'Selling details are not asked for here',
            code: 'SELLING_UNAVAILABLE',
          },
        };
      if (scoped(detailsDown, detailsWorkspace))
        return {
          status: 502,
          body: { error: true, message: 'Not now', code: 'UPSTREAM_ERROR' },
        };
      const given = (await read()) ?? {};
      const was = sellerDetails.get(detailsWorkspace);
      const legalName =
        typeof given.legalName === 'string'
          ? given.legalName.trim()
          : (was?.details.legalName ?? '');
      const fields = [];
      if (legalName.length < 2 || legalName.length > 200)
        fields.push('legalName');
      if (typeof given.address === 'string' && given.address.length > 300)
        fields.push('address');
      if (fields.length)
        return {
          status: 422,
          body: {
            error: true,
            message: 'Who sells is needed',
            code: 'SELLER_DETAILS_NEEDED',
            fields,
          },
        };
      const details = {
        legalName,
        business:
          typeof given.business === 'boolean'
            ? given.business
            : (was?.details.business ?? null),
        address:
          typeof given.address === 'string'
            ? given.address.trim() || null
            : (was?.details.address ?? null),
      };
      sellerDetails.set(detailsWorkspace, {
        details,
        saves: (was?.saves ?? 0) + 1,
      });
      log({ kind: 'save-seller-details', workspaceId: detailsWorkspace });
      return { status: 200, body: details };
    }

    // #799: the seller's invoice details, which <SellerInvoicing> reads
    // and saves on Selling > Seller details. Saved as given; Buildbase's own
    // checks of the details are its business, not this stand-in's.
    const [, invoicingWorkspace] =
      path.match(
        /^\/api\/v1\/public\/workspaces\/([^/]+)\/selling\/invoicing$/
      ) ?? [];
    if (invoicingWorkspace && (method === 'GET' || method === 'PUT')) {
      const refused = member?.(invoicingWorkspace);
      if (refused) return refused;
      if (method === 'PUT') {
        const { invoiceIssuer } = (await read()) ?? {};
        if (!invoiceIssuer?.legalName || !invoiceIssuer?.address)
          return invalid('invoiceIssuer', 'legalName and address are needed');
        invoicing.set(invoicingWorkspace, invoiceIssuer);
        log({ kind: 'save-invoicing', workspaceId: invoicingWorkspace });
      }
      const invoiceIssuer = invoicing.get(invoicingWorkspace) ?? null;
      return {
        status: 200,
        body: { invoiceIssuer, issuedBy: 'seller', ready: !!invoiceIssuer },
      };
    }

    if (
      method === 'GET' &&
      path === `/api/v1/public/item-types/${SHIPPED_ITEM_TYPE.key}`
    ) {
      if (!headers['x-session-id'] && !headers.authorization)
        return { status: 401, body: 'Unauthorized' };
      return { status: 200, body: SHIPPED_ITEM_TYPE };
    }

    if (method === 'GET' && path === '/api/v1/server/commerce/shipping-rates') {
      const token = (headers.authorization ?? '').replace(/^Bearer /, '');
      if (token !== apiToken) return { status: 401, body: 'Unauthorized' };
      const wanted = params.get('sellerId') ?? '';
      if (!isHex24(wanted)) return invalid('sellerId', 'Not a valid id');
      const own = [...rates].find(([id]) => sellerId(id) === wanted);
      return { status: 200, body: { docs: own?.[1] ?? [] } };
    }

    const [, ratesWorkspace] =
      path.match(/^\/api\/v1\/public\/workspaces\/([^/]+)\/shipping-rates$/) ??
      [];
    if (ratesWorkspace && (method === 'GET' || method === 'POST')) {
      const refused = member?.(ratesWorkspace);
      if (refused) return refused;
      const own = rates.get(ratesWorkspace) ?? [];
      if (method === 'GET') {
        reads.push({
          at: iso(),
          kind: 'shipping',
          workspaceId: ratesWorkspace,
        });
        return { status: 200, body: { docs: own } };
      }
      const made = rateView(ratesWorkspace, await read());
      rates.set(ratesWorkspace, [...own, made]);
      return { status: 201, body: made };
    }

    const [, syncWorkspace, syncPart, syncConnect] =
      path.match(
        /^\/api\/v1\/public\/workspaces\/([^/]+)\/calendar-sync(?:\/(meeting|google|microsoft|zoom)(\/connect)?)?$/
      ) ?? [];
    if (syncWorkspace) {
      const refused = member?.(syncWorkspace);
      if (refused) return refused;
      const kept = calendarSyncOf(syncWorkspace);
      const own = kept.connections.find((one) => one.provider === syncPart);
      if (method === 'GET' && !syncPart) return { status: 200, body: kept };
      if (method === 'PUT' && syncPart === 'meeting') {
        const { provider, linkUrl = null } = await read();
        if (provider === 'link' && !linkUrl)
          return refusal(
            422,
            'CALENDAR_SYNC_REFUSED',
            'Add the meeting link to use.',
            [
              {
                path: 'linkUrl',
                code: 'link_required',
                message: 'Add the meeting link to use.',
              },
            ]
          );
        kept.meeting = { provider, linkUrl };
        return { status: 200, body: kept };
      }
      if (method === 'POST' && syncConnect) {
        if (!kept.available[syncPart])
          return refusal(409, 'CALENDAR_SYNC_UNAVAILABLE', 'Not set up');
        const back = new URL((await read()).returnUrl);
        back.searchParams.set('calendar_sync', 'connected');
        kept.connections = [
          ...kept.connections.filter((one) => one.provider !== syncPart),
          {
            provider: syncPart,
            status: 'active',
            accountEmail: 'creator@example.com',
            readBusy: true,
            writeEvents: true,
            connectedAt: iso(),
            lastSyncAt: null,
            lastError: null,
            lastErrorAt: null,
          },
        ];
        return { status: 200, body: { url: back.href } };
      }
      if (syncPart && !own)
        return refusal(404, 'CALENDAR_CONNECTION_NOT_FOUND', 'Not connected');
      if (method === 'PATCH') Object.assign(own, await read());
      else if (method === 'DELETE')
        kept.connections = kept.connections.filter((one) => one !== own);
      return { status: 200, body: kept };
    }

    const [, ownWorkspace, ownItem] =
      path.match(/^\/api\/v1\/public\/workspaces\/([^/]+)\/items\/([^/]+)$/) ??
      [];
    if (ownWorkspace && (method === 'GET' || method === 'PUT')) {
      reads.push({ at: iso(), kind: 'contents', workspaceId: ownWorkspace });
      const refused = member?.(ownWorkspace);
      if (refused) return refused;
      if (!isHex24(ownItem)) return invalid('id', 'Not a valid id');
      const entry = items.get(ownItem);
      if (!entry || entry.workspaceId !== ownWorkspace)
        return refusal(404, 'ITEM_NOT_FOUND', 'No such item');
      if (method === 'PUT') saveItem(entry, await read());
      return { status: 200, body: ownItemView(entry) };
    }

    const [, publishWorkspace, publishItem, move] =
      path.match(
        /^\/api\/v1\/public\/workspaces\/([^/]+)\/items\/([^/]+)\/(publish|archive)$/
      ) ?? [];
    if (publishWorkspace && method === 'POST') {
      const refused = member?.(publishWorkspace);
      if (refused) return refused;
      const entry = items.get(publishItem);
      if (!entry || entry.workspaceId !== publishWorkspace)
        return refusal(404, 'ITEM_NOT_FOUND', 'No such item');
      if (move === 'archive') {
        entry.item.status = 'archived';
        entry.item.archivedAt = iso();
      } else {
        entry.item.status = 'published';
        entry.item.publishedAt = iso();
      }
      return { status: 200, body: ownItemView(entry) };
    }

    const [, releasesWorkspace] =
      path.match(/^\/api\/v1\/public\/workspaces\/([^/]+)\/releases$/) ?? [];
    if (releasesWorkspace && method === 'GET') {
      reads.push({
        at: iso(),
        kind: 'releases',
        workspaceId: releasesWorkspace,
      });
      const refused = member?.(releasesWorkspace);
      if (refused) return refused;
      const seriesId = params.get('seriesId');
      const status = params.get('status');
      const limit = Number(params.get('limit') ?? 20);
      const all = [...items.values()]
        .filter(
          (entry) =>
            entry.workspaceId === releasesWorkspace &&
            (entry.content === 'file' || entry.content === 'draft-file')
        )
        .map(releaseOf)
        .filter(
          (release) =>
            (!seriesId || release.seriesId === seriesId) &&
            (!status || release.status === status)
        )
        .reverse();
      const docs = all.slice(0, limit);
      return {
        status: 200,
        body: {
          docs,
          totalDocs: all.length,
          page: 1,
          limit,
          hasNextPage: all.length > docs.length,
        },
      };
    }

    const [, itemsWorkspace] =
      path.match(/^\/api\/v1\/public\/workspaces\/([^/]+)\/items$/) ?? [];
    if (itemsWorkspace && method === 'GET') {
      reads.push({ at: iso(), kind: 'items', workspaceId: itemsWorkspace });
      const refused = member?.(itemsWorkspace);
      if (refused) return refused;
      const status = params.get('status');
      const docs = [...items.values()]
        .filter(
          (entry) =>
            entry.workspaceId === itemsWorkspace &&
            entry.state !== 'removed' &&
            (!status || entry.item.status === status)
        )
        .map((entry) => entry.item)
        .reverse();
      const count = (one) => docs.filter((item) => item.status === one).length;
      return {
        status: 200,
        body: {
          docs,
          counts: {
            archived: 0,
            draft: count('draft'),
            pending_review: 0,
            published: count('published'),
            rejected: 0,
            unlisted: count('unlisted'),
          },
          hasNextPage: false,
          hasPrevPage: false,
          limit: Number(params.get('limit') ?? 20),
          nextPage: null,
          page: 1,
          pagingCounter: 1,
          prevPage: null,
          totalDocs: docs.length,
          totalPages: 1,
        },
      };
    }

    if (itemsWorkspace && method === 'POST') {
      const refused = member?.(itemsWorkspace);
      if (refused) return refused;
      const given = await read();
      const problems = (given.variants ?? []).flatMap((variant) =>
        (variant.prices ?? [])
          .filter(
            (one) =>
              one.mode === 'fixed' &&
              !(Number.isInteger(one.amount) && one.amount > 0)
          )
          .map((one) => ({
            path: `variants.${variant.id}.prices.${one.id}`,
            code: 'invalid',
            message: 'A fixed price is a whole number of cents above 0',
          }))
      );
      if (problems.length)
        return refusal(
          422,
          'ITEM_INVALID',
          'Some details need fixing before this can be saved',
          problems
        );
      const id = makeItem(itemsWorkspace, {});
      const entry = items.get(id);
      entry.content = 'none';
      entry.item = {
        ...entry.item,
        benefits: [],
        ...given,
        status: 'draft',
        publishedAt: null,
        archivedAt: null,
        review: null,
        soldPriceIds: [],
      };
      const view = { ...entry.item, problems: [] };
      delete view.restricted;
      return { status: 201, body: { ...view, createdAt: view.updatedAt } };
    }

    // A seller's bookings (#372): the workspace's own, for its members, and
    // every seller's for the org key, which filters by item only.
    const [, bookingsWorkspace] =
      path.match(/^\/api\/v1\/public\/workspaces\/([^/]+)\/sales\/bookings$/) ??
      [];
    const everySeller = path === '/api/v1/server/commerce/bookings';
    if ((bookingsWorkspace || everySeller) && method === 'GET') {
      if (everySeller && headers.authorization !== `Bearer ${apiToken}`)
        return { status: 401, body: 'Unauthorized' };
      const refused = bookingsWorkspace && member?.(bookingsWorkspace);
      if (refused) return refused;
      const itemId = params.get('itemId');
      const status = params.get('status');
      const from = Date.parse(params.get('from') ?? '');
      const to = Date.parse(params.get('to') ?? '');
      const docs = [...orders.values()]
        .filter((kept) => everySeller || kept.workspaceId === bookingsWorkspace)
        .map(guestBooking)
        .filter(
          (one) =>
            one &&
            (!itemId || one.itemId === itemId) &&
            (!status || one.status === status) &&
            !(Date.parse(one.start) < from) &&
            !(Date.parse(one.start) >= to)
        )
        .map(({ actions: _actions, ...one }) => ({ ...one, overbooked: false }))
        .sort((a, b) => (a.start < b.start ? -1 : 1));
      if (params.get('sort') === '-start') docs.reverse();
      return {
        status: 200,
        body: {
          docs,
          hasNextPage: false,
          hasPrevPage: false,
          limit: 100,
          nextPage: null,
          page: 1,
          pagingCounter: 1,
          prevPage: null,
          totalDocs: docs.length,
          totalPages: 1,
        },
      };
    }

    const [, salesWorkspace] =
      path.match(/^\/api\/v1\/public\/workspaces\/([^/]+)\/sales$/) ?? [];
    if (salesWorkspace && method === 'GET') {
      const refused = member?.(salesWorkspace);
      if (refused) return refused;
      const limit = Number(params.get('limit') ?? 20);
      const page = Number(params.get('page') ?? 1);
      if (!Number.isInteger(limit) || limit < 1 || limit > 100)
        return invalid('limit', 'limit must be 1 to 100');
      if (!Number.isInteger(page) || page < 1 || page > 10000)
        return invalid('page', 'page must be 1 to 10000');
      const status = params.get('paymentStatus');
      const all = [...orders.values()]
        .filter(
          (kept) =>
            kept.workspaceId === salesWorkspace &&
            (!status || kept.order.paymentStatus === status)
        )
        .reverse()
        .map((kept) => {
          // A list carries no parcels: only a read of one order does.
          const listed = saleOf(kept);
          delete listed.shipments;
          return listed;
        });
      const docs = all.slice((page - 1) * limit, page * limit);
      const totalPages = Math.max(Math.ceil(all.length / limit), 1);
      return {
        status: 200,
        body: {
          docs,
          hasNextPage: page < totalPages,
          hasPrevPage: page > 1,
          limit,
          nextPage: page < totalPages ? page + 1 : null,
          page,
          pagingCounter: (page - 1) * limit + 1,
          prevPage: page > 1 ? page - 1 : null,
          totalDocs: all.length,
          totalPages,
        },
      };
    }

    // A sale's receipt sent again (#1553), as its seller: once a minute
    // and three times a day for each order, whoever asks.
    const [, receiptWorkspace, receiptOrder] =
      path.match(
        /^\/api\/v1\/public\/workspaces\/([^/]+)\/sales\/([a-f0-9]{24})\/receipt\/resend$/
      ) ?? [];
    if (receiptOrder && method === 'POST') {
      // A platform from before the selling release has no such route.
      if (oldPlatform.has(receiptWorkspace))
        return { status: 404, body: 'Not Found' };
      const refused = member?.(receiptWorkspace) ?? manager?.(receiptWorkspace);
      if (refused) return refused;
      const kept = orders.get(receiptOrder);
      const email = kept?.order.buyer?.email;
      if (
        !kept ||
        kept.workspaceId !== receiptWorkspace ||
        kept.order.checkout !== 'complete' ||
        !email
      )
        return refusal(404, 'ORDER_NOT_FOUND', 'Order not found.');
      log({
        kind: 'sale-receipt',
        workspaceId: receiptWorkspace,
        orderId: receiptOrder,
      });
      if (kept.receiptDown)
        return { status: 502, body: { error: true, message: 'Bad gateway' } };
      const now = Date.now();
      const day = 24 * 3600_000;
      const today = (kept.receiptSends ?? []).filter(
        (at) => now - Date.parse(at) < day
      );
      const last = today.at(-1);
      const limitedFor = (ms) => ({
        status: 429,
        body: {
          error: true,
          message:
            'This receipt was sent a moment ago, or three times today. Please try again later.',
          code: 'RECEIPT_LIMITED',
          retryAfter: Math.max(1, Math.ceil(ms / 1000)),
        },
      });
      if (last && now - Date.parse(last) < 60_000)
        return limitedFor(60_000 - (now - Date.parse(last)));
      if (today.length >= 3)
        return limitedFor(day - (now - Date.parse(today[0])));
      kept.receiptSends = [...today, new Date(now).toISOString()];
      const [name = '', domain = ''] = email.split('@');
      return {
        status: 200,
        body: { sentTo: `${name.slice(0, 1)}•••@${domain}` },
      };
    }

    // One sale and the work on it (#395): read, a line fulfilled, the rest
    // of a deposit charged and a payment refunded, as its seller.
    const [, saleWorkspace, saleId, saleAct] =
      path.match(
        /^\/api\/v1\/public\/workspaces\/([^/]+)\/sales\/([a-f0-9]{24})(?:\/(refund|lines\/1\/fulfil|parts\/1\/charge))?$/
      ) ?? [];
    if (saleId && method === (saleAct ? 'POST' : 'GET')) {
      const refused = member?.(saleWorkspace);
      if (refused) return refused;
      const kept = orders.get(saleId);
      if (!kept || kept.workspaceId !== saleWorkspace)
        return refusal(404, 'ORDER_NOT_FOUND', 'No such order');
      const { order } = kept;
      // Each payment toward the order, the deposit and the rest apart.
      const paidParts = order.parts?.filter((one) => one.status === 'paid');
      // A membership joined with a free trial has paid nothing (#346).
      const joined = memberships.of(saleId);
      const free = joined?.status === 'trialing';
      const payments = (
        paidParts ??
        // Months paid since, as POST /e2e/membership gave them.
        joined?.paid ??
        (free ? [] : [{ index: 0, amount: order.total }])
      ).map((one) => ({
        id: hex24(`payment:${saleId}:${one.index}`),
        ...(paidParts
          ? {}
          : {
              kind: one.kind ?? 'full',
              paidAt: one.paidAt ?? order.paidAt,
            }),
        amount: one.amount,
        refunded: kept.refunds?.includes(one.index) ? one.amount : 0,
      }));
      const view = () => ({ ...saleOf(kept), payments });
      if (!saleAct) return { status: 200, body: view() };
      const given = (await read()) ?? {};
      log({
        kind: `sale-${saleAct.split('/').pop()}`,
        workspaceId: saleWorkspace,
        orderId: saleId,
        asked: given,
      });
      if (saleAct === 'refund') {
        // An older body check refuses fields it doesn't know.
        if (
          oldPlatform.has(saleWorkspace) &&
          (given.seenRefunded !== undefined || given.tellBuyer !== undefined)
        )
          return invalid('seenRefunded', '"seenRefunded" is not allowed');
        // Two people refunding at once (#1553): refused before anything
        // goes back, with what is refunded and left now.
        if (
          given.seenRefunded !== undefined &&
          given.seenRefunded !== (order.refunded ?? 0)
        )
          return {
            status: 409,
            body: {
              error: true,
              message:
                'This order was refunded meanwhile. Read it again and retry.',
              code: 'ORDER_STATE_CONFLICT',
              refunded: order.refunded ?? 0,
              left: Math.max(order.total - (order.refunded ?? 0), 0),
            },
          };
        if (order.parts && !given.paymentId)
          return refusal(422, 'REFUND_REFUSED', 'Name the payment to refund');
        kept.refunds = (kept.refunds ?? []).concat(
          payments.findIndex(
            (one) => !given.paymentId || one.id === given.paymentId
          )
        );
        // What went back so far: all of it, or the payments named.
        const back = payments.filter((one, index) =>
          kept.refunds.includes(index)
        );
        const amount = back.at(-1)?.amount ?? 0;
        order.refunded = back.reduce((all, one) => all + one.amount, 0);
        order.paymentStatus =
          back.length >= payments.length ? 'refunded' : 'partially_refunded';
        for (const one of back) one.refunded = one.amount;
        // As Buildbase answers a refund: the order as it now stands, and
        // the refund made.
        return {
          status: 200,
          body: {
            order: view(),
            refund: { id: hex24(`refund:${saleId}:${back.length}`), amount },
          },
        };
      }
      if (saleAct === 'parts/1/charge') {
        if (!['due', 'failed'].includes(order.parts?.[1].status))
          return refusal(409, 'PART_REFUSED', 'That part cannot be charged');
        if (kept.refuseCharge)
          Object.assign(order.parts[1], {
            status: 'failed',
            failedAt: iso(),
            failureCode: 'card_declined',
          });
        else payPart(order, 1);
        return { status: 200, body: { order: view(), url: null } };
      }
      if (order.lines[0].fulfilment === 'fulfilled')
        return refusal(409, 'FULFILMENT_REFUSED', 'Already fulfilled');
      order.lines[0].fulfilment = given.status ?? 'fulfilled';
      order.lines[0].fulfilmentNote = given.note ?? null;
      return { status: 200, body: view() };
    }

    // A sale's parcels, as its seller reads, makes and moves them (#401).
    const [, shipWorkspace, shipOrder, parcelId] =
      path.match(
        /^\/api\/v1\/public\/workspaces\/([^/]+)\/sales\/([^/]+)\/shipments(?:\/([^/]+)\/status)?$/
      ) ?? [];
    if (shipWorkspace) {
      const refused = member?.(shipWorkspace);
      if (refused) return refused;
      const kept = orders.get(shipOrder);
      if (kept?.workspaceId !== shipWorkspace)
        return refusal(404, 'ORDER_NOT_FOUND', 'No such order');
      const parcels = kept.order.shipments ?? [];
      if (method === 'GET' && !parcelId)
        return { status: 200, body: { docs: parcels } };
      if (method === 'POST') {
        const given = await read();
        const parcel = parcels.find((one) => one.id === parcelId);
        if (parcelId && !parcel)
          return refusal(404, 'SHIPMENT_NOT_FOUND', 'No such shipment');
        if (!parcelId && kept.order.paymentStatus !== 'paid')
          return refusal(422, 'SHIPMENT_REFUSED', 'Nothing to ship', [
            {
              path: 'lines',
              code: 'nothing_to_ship',
              message: 'Nothing to ship',
            },
          ]);
        const shipment = shipmentOf(
          kept,
          parcelId
            ? { id: parcelId, status: given.status }
            : {
                ...given,
                carrier: given.carrier ?? null,
                status: 'label_created',
                linkable: false,
              }
        );
        return {
          status: parcelId ? 200 : 201,
          body: { order: saleOf(kept), shipment },
        };
      }
    }

    // What an email bought from one seller (#381), for the org key: newest
    // first, each with its token, as `commerce/buyers/orders` answers.
    if (path === '/api/v1/server/commerce/buyers/orders' && method === 'GET') {
      if (headers.authorization !== `Bearer ${apiToken}`)
        return { status: 401, body: 'Unauthorized' };
      const email = (params.get('email') ?? '').trim().toLowerCase();
      const sellerId = params.get('sellerId');
      if (!email || params.get('sellerType') !== 'workspace' || !sellerId)
        return { status: 400, body: { message: 'Name the buyer and seller' } };
      const [page, limit] = ['page', 'limit'].map((name, n) =>
        Number(params.get(name) ?? [1, 20][n])
      );
      const bought = [...orders.values()]
        .filter(
          (kept) =>
            kept.workspaceId === sellerId &&
            kept.order.buyer?.email?.toLowerCase() === email &&
            [
              'paid',
              'partially_paid',
              'partially_refunded',
              'refunded',
            ].includes(kept.order.paymentStatus)
        )
        .reverse();
      return {
        status: 200,
        body: {
          docs: bought
            .slice((page - 1) * limit, page * limit)
            .map((kept) => ({ ...kept.order, token: kept.token })),
          total: bought.length,
          page,
          limit,
        },
      };
    }

    const [, serverOrder] =
      path.match(/^\/api\/v1\/server\/commerce\/orders\/([a-f0-9]{24})$/) ?? [];
    if (serverOrder && method === 'GET') {
      const token = (headers.authorization ?? '').replace(/^Bearer /, '');
      if (token !== apiToken) return { status: 401, body: 'Unauthorized' };
      const kept = orders.get(serverOrder);
      return kept
        ? { status: 200, body: kept.order }
        : refusal(404, 'ORDER_NOT_FOUND', 'No such order');
    }

    // A doc by its path (docs.path.get), as Start selling reads the Seller
    // terms (#187): only `legal/seller-terms`, only with the org's key.
    if (path === '/api/docs/path' && method === 'GET') {
      const token = (headers.authorization ?? '').replace(/^Bearer /, '');
      if (token !== apiToken) return { status: 401, body: 'Unauthorized' };
      const wanted = params.get('path');
      // The fans' terms of a page's own affiliate program (app#1018) too.
      if (!Object.hasOwn(MADE_UP_DOCS, wanted ?? ''))
        return refusal(404, 'DOC_NOT_FOUND', 'No such doc');
      return {
        status: 200,
        body: {
          success: true,
          data: {
            path: wanted,
            ...MADE_UP_DOCS[wanted],
            published: true,
            archived: false,
          },
        },
      };
    }

    // An org API key exchanged for a session (token.exchange.create), as
    // the sites Worker does to read items for /buy (#190). Only the org's
    // own key: anything else is refused, as Buildbase does.
    if (path === '/api/v1/public/token/exchange' && method === 'POST') {
      const given = await read();
      const token =
        typeof given?.token === 'string'
          ? given.token.replace(/^Bearer /, '')
          : '';
      if (!token || token.length < 3)
        return invalid('token', 'token is required');
      if (token !== apiToken) return { status: 401, body: 'Unauthorized' };
      return {
        status: 200,
        body: {
          expiresIn: 3600,
          orgId,
          sessionId: `bb-exchanged-${randomBytes(8).toString('hex')}`,
          userId: '0000000000000000000a0e2e',
        },
      };
    }

    /** A seller as the app's server reads it (`SellerServerView`). */
    const serverSeller = (one) => {
      const seller = sellerAccount(one);
      return {
        id: seller._id,
        workspaceId: one,
        status: seller.status,
        pausedBy: seller.status === 'paused' ? 'org' : null,
      };
    };

    if (path === '/api/v1/server/commerce/sellers' && method === 'GET') {
      const token = (headers.authorization ?? '').replace(/^Bearer /, '');
      if (token !== apiToken) return { status: 401, body: 'Unauthorized' };
      const wanted = params.get('workspaceId');
      if (!wanted || [...params.keys()].some((key) => key !== 'workspaceId'))
        return invalid('workspaceId', 'the stand-in lists by workspace only');
      return {
        status: 200,
        body: {
          docs:
            sellers.has(wanted) && sellerAccount(wanted)
              ? [serverSeller(wanted)]
              : [],
          next: null,
        },
      };
    }

    const [, pausedSeller] =
      path.match(/^\/api\/v1\/server\/commerce\/sellers\/([^/]+)\/pause$/) ??
      [];
    if (pausedSeller && method === 'POST') {
      const token = (headers.authorization ?? '').replace(/^Bearer /, '');
      if (token !== apiToken) return { status: 401, body: 'Unauthorized' };
      const given = await read();
      const workspaceId = [...sellers.keys()].find(
        (one) => sellerId(one) === pausedSeller && sellerState(one) !== 'none'
      );
      let answer;
      if (
        given &&
        (Object.keys(given).some((key) => key !== 'reason') ||
          (given.reason !== undefined &&
            (typeof given.reason !== 'string' || given.reason.length > 500)))
      )
        answer = invalid('reason', 'reason must be text up to 500 characters');
      else if (!workspaceId)
        answer = refusal(404, 'SELLER_NOT_FOUND', 'No such seller');
      else if (['paused', 'closed'].includes(sellerState(workspaceId)))
        answer = refusal(
          409,
          'SELLER_STATE_CONFLICT',
          'The seller is already paused'
        );
      else {
        sellers.set(workspaceId, 'paused');
        answer = { status: 200, body: serverSeller(workspaceId) };
      }
      log({
        kind: 'pause-seller',
        workspaceId: workspaceId ?? null,
        sellerId: pausedSeller,
        reason: typeof given?.reason === 'string' ? given.reason : null,
        status: answer.status,
        code: answer.body?.code ?? null,
      });
      return answer;
    }

    return undefined;
  }

  return { route, checkoutPage, finishCheckout, sellerId };
}
