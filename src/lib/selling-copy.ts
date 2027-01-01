/*
 * Every selling word a creator or a buyer reads (#194), in one place, so
 * the words match the selling boards in Levuche/design word for word and
 * one test (selling-copy.test.ts) can check them all for banned words.
 *
 * The boards: StartSellingFlow, SaleCardFlow, BuyerPreviewFlow,
 * SellingPublishFlow and PackLockFlow (app screens) and BuyerJourneyFlow
 * (the creator's page, /buy and the order page). Where a board shows a
 * placeholder ($[PRICE], [FEE]%, [Section], [ORDER NO]) the words here take
 * it as a parameter: prices and fees come from the product and from
 * feeSplit at runtime, never from this file. No number of money is ever
 * written here.
 *
 * Exports, and what the banned-words test checks:
 * - CREATOR_SELLING_WORDS and BUYER_SELLING_WORDS: every check, "pack"
 *   included (a creator sells a product, never a pack).
 * - STAFF_SELLING_WORDS: the /staff screen, for Levuche's own team, which
 *   may name the provider; not shown to creators or buyers.
 * - STRIPE_AGREEMENT_SENTENCE: Stripe's own sentence, quoted as Stripe
 *   gives it; the one exemption.
 *
 * Wording awaiting the owner's read: the boards' agent wrote these and the
 * owner hasn't confirmed them yet (design PR #42). Use them as they are;
 * when the owner answers, change them here and drop them from this list.
 * - The board's five Start selling step titles (CREATOR_SELLING_WORDS.startSelling
 *   .steps.*.title).
 * - The Needs a fix lines for selling-off, holder-missing and sell-kind
 *   (CREATOR_SELLING_WORDS.needsAFix).
 * - Payouts paused (CREATOR_SELLING_WORDS.publish.payoutsPaused).
 * - Can't check selling (CREATOR_SELLING_WORDS.publish.cantCheck).
 * - Not on a board, added for the contact email (#1516): its Start selling
 *   step (startSelling.steps.contact).
 * - Not on a board, added with the publish gates (#192): the fix buttons
 *   when no price can be shown (publish.buyPage, the pack's fixNoPrice), the
 *   refusals after a publish that didn't go out (publish.refused,
 *   publish.changed) and the agent's lines (publish.agentRefused,
 *   publish.agentFixFirst).
 * - Not on a board, added with the product-empty gate (#357): its Needs a
 *   fix line and button (CREATOR_SELLING_WORDS.publish.needsAFix).
 * - Not on a board, added when the product row could sell (#357): its
 *   section name and hint (CREATOR_SELLING_WORDS.section.row).
 * - Not on a board, added for pay what you want (#357): the price words
 *   (price.payWhatYouWant), the sale card's two lines above its splits
 *   (saleCard.atLeast, atSuggested) and the buyer's price field and its
 *   lines (BUYER_SELLING_WORDS.checkout.yourPrice to tooHigh).
 * - Not on a board, added for free claims (#365): the Free download
 *   section's name and hint (section.free), the sale card's free lines
 *   (saleCard.free), the free-countries gate, the claim page's words
 *   (BUYER_SELLING_WORDS.claim, buyNote.claimedAlready) and the products
 *   table's claims count (productsTable.claimed). A claim is never
 *   called a subscriber. Added with the free-download type (Dec 21): New
 *   free download (productsTable.newFree, sheet.newFreeTitle) and the
 *   sheet's kind and crossed-price lines (sheet.kind, sheet.crossed).
 * - Not on a board, added for tips (#361): the Tip jar's name and hint
 *   (section.tip), its Needs a fix line (needsAFix 'tip-amounts'), the sale
 *   card's tip lines (saleCard.tipFacts, tipTermsHeading,
 *   missing.tipAmounts), the fan's message (BUYER_SELLING_WORDS.checkout
 *   .message), the tip order page (order.tip), the message in an order's
 *   sheet (ordersTable.sheet.message) and New tip (productsTable.newTip).
 *   Copy says tip and support, never the words banned in the test.
 * - Not on a board, added for shipped products (#349): the sale card's lines
 *   for one (saleCard.shipped), the choices-changed and shipping-missing
 *   gates, policies-missing's shipping line, New shipped product
 *   (productsTable.newShipped) and Selling > Shipping (area.shipping).
 * - Not on a board, added for calls (#369): the sale card's call lines
 *   (saleCard.call, lengthChanged, picker.noCalls), the length-changed and
 *   call-place gates, sell-kind's line for a product of another kind, and
 *   New call with its price and time zone step (productsTable.newCall, sheet.call).
 * - Not on a board, added for emails to buyers (#279): the buy page's box
 *   (BUYER_SELLING_WORDS.checkout.news).
 * - Not on a board, added for custom work (#348): the Service section's
 *   name and hint (section.service), its two Needs a fix lines
 *   (needsAFix 'service-setup' and 'service-changed'), the sale card's
 *   lines (saleCard.service), New service and the sheet's deposit and
 *   questions (productsTable.newService, sheet.service), and the deposit
 *   line on the section and the buy page's lines
 *   (BUYER_SELLING_WORDS.service).
 * - Not on a board, added for memberships (#346): the Membership section's
 *   name and hint (section.membership), its two Needs a fix lines
 *   (needsAFix 'membership-setup' and 'membership-changed'), the sale
 *   card's lines (saleCard.membership), New membership and its form
 *   (productsTable.newMembership, sheet.membership), and what buyers read
 *   (BUYER_SELLING_WORDS.membership), who sees a section
 *   (section.whoSees), Selling > Members (members), and the members area and a member's own page
 *   (MEMBER_WORDS).
 * - Not on a board, added for a new Seller terms or fee version (#198):
 *   every line of CREATOR_SELLING_WORDS.termsChange. Its feeRise sentence
 *   and the 30 days' notice are a PROPOSAL for counsel too.
 * - Not on a board, added for the receipt sent again and two people
 *   refunding one order (#1553): ordersTable.sheet.resend to hours, raced
 *   and racedAll.
 * The owner picked sale card version B: the "I confirm the above" box,
 * saleCard.confirmBox, must be ticked before Put on sale works.
 */

import type { SellState } from '@levuche/ui';
import { type CallTimes, lengthWords, spanWords } from './selling/calls.ts';

/** Money already written for people (the product's price, or a feeSplit line). */
type Money = string;

/**
 * The four states a selling section draws on the creator's page: ui's
 * SellState (since ui 0.12.0), listed so tests can walk them.
 */
export const SELL_STATES = [
  'idle',
  'sold_out',
  'unavailable',
  'not_taking_orders',
] as const satisfies readonly SellState[];

export type SellStateCode = SellState;

/**
 * The states /buy decides every time it opens, because a cached page never
 * repaints (levuche-selling, rule 11).
 */
export const BUY_STATES = [
  'sold-out',
  'not-on-sale',
  'not-taking-orders',
  'busy',
  // This buyer, or their network, has unpaid checkouts open here already.
  'payments-open',
  // A call with no free time on any date (#370).
  'no-times',
] as const;

export type BuyStateCode = (typeof BUY_STATES)[number];

/**
 * The publish checks for a page that sells (sellingGates, levuche-selling
 * "Publish gates"). A new gate adds its code here and its words in
 * needsAFix, or the test fails.
 */
export const SELLING_GATES = [
  'page-not-paid',
  'selling-off',
  'seller-not-ready',
  'holder-missing',
  'terms-stale',
  'section-unconfirmed',
  'price-changed',
  'choices-changed',
  'length-changed',
  'product-gone',
  'product-empty',
  'call-place',
  'free-countries',
  'tip-amounts',
  'shipping-missing',
  'service-setup',
  'service-changed',
  'membership-setup',
  'membership-changed',
  'policies-missing',
  'seller-contact-missing',
  'sell-kind',
  'not-offered',
] as const;

export type SellingGateCode = (typeof SELLING_GATES)[number];

/**
 * Stripe's agreement sentence under the Seller-terms box, quoted as Stripe
 * gives it (StartSellingFlow, step 2). Exempt from the banned words: it
 * names Stripe's own agreement.
 */
export const STRIPE_AGREEMENT_SENTENCE =
  'By registering your account, you agree to our Seller terms and the Stripe Connected Account Agreement.';

/** A Needs a fix line on Publish, with its one fix button. */
interface FixLine {
  line: (section: string, ...rest: string[]) => string;
  fix?: (...values: string[]) => string;
}

/**
 * The four fee lines (ui's SaleSplit), on Start selling, the sale card,
 * See what buyers see and the Publish summary. Each amount comes from
 * feeSplit; the percent from the page's fee rule.
 */
/** How a price reads (#357). Not on a board. */
const PRICE = {
  /** A pay what you want price: "Pay what you want, from $5.00". */
  payWhatYouWant: (least: Money) => `Pay what you want, from ${least}`,
  /** A free claim (#365), in place of a price. */
  free: 'Free',
  /** A shipped product whose sizes differ in price (#349). */
  from: (least: Money) => `From ${least}`,
  /** A membership's monthly price (#346). */
  aMonth: (price: Money) => `${price} a month`,
};

/** How a membership's prices, trial and renewal read (#346). */
const MEMBERSHIP_LINES = {
  every: {
    month: PRICE.aMonth,
    year: (price: Money) => `${price} a year`,
  },
  trial: (days: number) =>
    days === 1 ? 'Free for the first day' : `Free for the first ${days} days`,
  renews: {
    month: 'Renews every month until you cancel.',
    year: 'Renews every year until you cancel.',
  },
};

/**
 * A call's cancel and move rules, as its creator reads them (#369). A free
 * call says nothing of money: there's none to give back.
 */
function callRules(
  call: Pick<CallTimes, 'cancel' | 'move'>,
  free = false
): string {
  const cancel = call.cancel
    ? `Buyers can cancel until ${spanWords(call.cancel.minutesBefore)} before${
        free
          ? ''
          : call.cancel.refund === 'full'
            ? ' and get all their money back'
            : ', with no refund'
      }.`
    : 'Buyers can’t cancel on their own.';
  const times =
    call.move?.maxTimes === 1
      ? 'once'
      : call.move?.maxTimes === 2
        ? 'twice'
        : `${call.move?.maxTimes} times`;
  const move = call.move
    ? `They can move it until ${spanWords(call.move.minutesBefore)} before, ${times}.`
    : 'They can’t move it to another time.';
  return `${cancel} ${move}`;
}

const SALE_SPLIT = {
  buyerPays: 'Buyer pays',
  levucheFee: (feePercent: string) => `Levuche fee (${feePercent}%)`,
  cardFee: 'Stripe’s card fee, about',
  youGet: 'You get about',
  /** A fee line's amount, taken off the price. */
  minus: (amount: Money) => `−${amount}`,
  /** Under the fee lines, when there's a yearly limit (fee-year.ts). */
  yearlyLimit: (most: Money) =>
    `Levuche never takes more than ${most} a year from your page. After that its fee is 0% until your next year starts.`,
  payout:
    'Stripe sets when you’re paid. Your first payout usually takes longer.',
} as const;

/**
 * The Needs a fix line and fix button for each selling gate on Publish
 * (SellingPublishFlow).
 */
const NEEDS_A_FIX: Readonly<Record<SellingGateCode, FixLine>> = {
  'page-not-paid': {
    line: () => 'Buy your page to publish it.',
    fix: (price) => `Buy for ${price}`,
  },
  'selling-off': {
    line: () =>
      'Selling is off on this page right now. Hide its selling sections to publish the rest.',
    fix: () => 'Hide selling sections',
  },
  'seller-not-ready': {
    line: () => 'Selling isn’t set up for this page.',
    fix: () => 'Start selling',
  },
  'holder-missing': {
    line: () =>
      'The person who set up selling no longer has access to this page. Someone who can pay for it needs to set it up again.',
    fix: () => 'Start selling',
  },
  'terms-stale': {
    line: () => 'Agree to the new Seller terms to keep selling changes.',
    fix: () => 'Read and agree',
  },
  'section-unconfirmed': {
    line: (section) => `${section}: confirm the sale details.`,
    fix: () => 'Open the section',
  },
  'price-changed': {
    line: (section, newPrice) =>
      `${section}: its price changed to ${newPrice}. Confirm the new price to put it back on sale.`,
    fix: () => 'Confirm new price',
  },
  // A shipped product (#349): a size or colour was added, taken off or
  // priced again, so no one new price can be named.
  'choices-changed': {
    line: (section) =>
      `${section}: its product’s options or prices changed. Confirm them to put it back on sale.`,
    fix: () => 'Confirm the changes',
  },
  'length-changed': {
    line: (section, newLength) =>
      `${section}: its length changed to ${newLength}. Confirm the new length to put it back on sale.`,
    fix: () => 'Confirm new length',
  },
  'product-gone': {
    // True for a product taken off sale and for one never put on sale,
    // such as a draft an agent picked (#1039).
    line: (section) =>
      `${section}: its product isn’t on sale. Publish it in your Store, under Products, or pick another.`,
    fix: () => 'Pick a product',
  },
  'product-empty': {
    line: (section) =>
      `${section}: its product has nothing for buyers to get yet. Add a file, link or message to it.`,
    fix: () => 'Open your products',
  },
  'call-place': {
    line: (section) =>
      `${section}: buyers can’t tell where the call is yet. Add a meeting link, or a message with the place, to its product. Or set one link for every call in Bookings.`,
    fix: () => 'Open your products',
  },
  'free-countries': {
    line: (section) =>
      `${section}: its free product is limited to some countries, and a free product can’t be. Take the country list off it.`,
    fix: () => 'Open your products',
  },
  'tip-amounts': {
    line: (section) =>
      `${section}: its amounts must fit its product’s least and most price. Change them to fit.`,
    fix: () => 'Open the section',
  },
  'shipping-missing': {
    line: (section) =>
      `${section}: no shipping rate can send its product yet. Add a rate in its currency for the countries you ship to.`,
    fix: () => 'Set up shipping',
  },
  'service-setup': {
    line: (section) =>
      `${section}: its service isn’t complete. It needs up to 3 packages with a fixed price each, a delivery time of 1 to 60 days, and up to 5 questions.`,
    fix: () => 'Open your products',
  },
  'service-changed': {
    line: (section) =>
      `${section}: its packages, deposit, delivery time or questions changed. Confirm them to put it back on sale.`,
    fix: () => 'Open the section',
  },
  'membership-setup': {
    line: (section) =>
      `${section}: its membership isn’t complete. It needs 1 to 4 tiers with different names and a monthly price each.`,
    fix: () => 'Open your products',
  },
  'membership-changed': {
    line: (section) =>
      `${section}: its tiers, prices, perks or free trial changed. Confirm them to put it back on sale.`,
    fix: () => 'Open the section',
  },
  'policies-missing': {
    // `ships`: something on the page is shipped (#349).
    line: (_section, ships) =>
      ships
        ? 'Your page sells something you ship, so it needs your Terms, Refund policy, Privacy policy, and Shipping and returns policy.'
        : 'Your page sells, so it needs your Terms, Refund policy and Privacy policy.',
    fix: () => 'Write them',
  },
  'seller-contact-missing': {
    line: () =>
      'Your page sells, so buyers need an email they can write to you at.',
    fix: () => 'Add your contact details',
  },
  'sell-kind': {
    // Another page's product, or one of the wrong kind, as a download in a
    // Booking section (#369).
    line: (section) =>
      `${section}: it can’t sell that product. Pick one of this page’s products that fits it.`,
    fix: () => 'Pick a product',
  },
  // A section ui has that Levuche doesn't offer, on an old draft.
  'not-offered': {
    line: (section) =>
      `${section}: this section isn’t offered. Remove it to publish your page.`,
    fix: () => 'Open the section',
  },
};

/** Words a creator reads about selling, in the app. */
export const CREATOR_SELLING_WORDS = {
  /** The Selling group and its section in Add a section (PackLockFlow). */
  section: {
    group: 'Store',
    name: 'Featured product',
    hint: 'One product with a Buy button',
    /** The smaller selling section, ui's PackRow (#357). Not on a board. */
    row: {
      name: 'Product in a list',
      hint: 'A product with its price and a Buy button, in a row',
    },
    /** A Free download, ui's LeadMagnet with a product (#365). Not on a board. */
    free: {
      name: 'Free download',
      hint: 'Something free people get by email',
    },
    /** The Tip jar, ui's TipJar selling a tip product (#361). Not on a board. */
    tip: {
      name: 'Tip jar',
      hint: 'Fans tip you an amount they choose',
      /**
       * The Amounts setting's help in the editor (#1280): typed as fans
       * read them, kept in the currency's smallest unit behind the scenes.
       */
      amountsHelp: (currency: string | null) =>
        currency
          ? `Type each amount as fans read it, like 3 or 2.50, in ${currency}, the product’s currency.`
          : 'Type each amount as fans read it, like 3 or 2.50. The currency comes from the product you pick.',
      /** An amount box with something that isn't an amount of that currency. */
      amountProblem: 'Type an amount, like 3 or 2.50.',
    },
    /** A Service, ui's ServiceCard selling custom work (#348). Not on a board. */
    service: {
      name: 'Service',
      hint: 'Work you do for one buyer, with your questions',
    },
    /** A Membership, ui's PricingTable selling one (#346). Not on a board. */
    membership: {
      name: 'Membership',
      hint: 'Up to 4 tiers fans join by the month or the year',
      /** In the editor, before a membership is picked. */
      empty: 'Your tiers',
      emptyHint: 'Pick a membership in this section’s settings to show them.',
    },
    /** Who sees a section (#383), on a page that sold a membership. */
    whoSees: {
      label: 'Who sees it',
      hint: 'Sections for members show on your members area, never on your page.',
      /** Under it once it's for members. Its pictures keep an open address. */
      pictures:
        'Anyone who has the address of a picture in it can still open that picture.',
      everyone: 'Everyone',
      any: 'All members',
      from: (tier: string) => `${tier} members and higher tiers`,
      /** A tier it was set to that no membership here has now. */
      gone: 'A tier you no longer have',
      /** Under the section's name in the list. */
      note: (who: string) => `Only for members: ${who}`,
    },
  },

  /**
   * What an AI agent reads about selling (#193, plan D10): it may add a
   * selling section and read the selling status; the creator does every
   * step that commits. Agents pass these on to the creator, so they're
   * checked like the rest. Not on a board.
   */
  agent: {
    /** A selling section in list_sections and get_section_catalog. */
    canAdd:
      'You can add it with add_section. It reads “Not on sale yet · added by your assistant” until the creator picks the product in Levuche and puts it on sale there.',
    /** add_section's answer for a selling section. */
    added:
      'Added, not on sale. Tell the creator: they pick the product in Levuche and put it on sale there; you can’t.',
    /** settingsProblems: a setting only the creator's product sets. */
    creatorsSetting: (name: string) =>
      `“${name}” is the creator’s to set, in Levuche: they pick the product, and its price comes with it.`,
    /** add_section or get_section_schema on a page that doesn't sell. */
    notOnThisPage:
      'This page doesn’t show selling sections. Call list_sections with its site_id for the ones it does.',
    /** get_selling_status. */
    status: {
      notInPilot:
        'This page doesn’t sell: the Levuche team turned selling off for it.',
      next: 'Only the creator agrees to the Seller terms, sets up payments, picks products and puts them on sale, in Levuche. Tell them what’s left; don’t try it yourself.',
      feeRule:
        'Levuche takes a small fee on each sale, only when the creator sells. The creator sees the numbers in Levuche before anything goes on sale; don’t quote one.',
    },
    /** publish_draft or rollback_version when the live page sells. */
    liveSells:
      'The live page sells, so only the creator can change what’s live, from the Publish screen in Levuche.',
  },

  /** Start selling, /sites/<id>/selling (StartSellingFlow). */
  startSelling: {
    title: 'Start selling',
    lead: 'You’re the seller. Taxes, refunds and disputes are yours.',
    stepsLabel: 'Steps to start selling',
    stepOf: (step: number, of: number) => `Step ${step} of ${of}`,
    done: 'Done',
    steps: {
      buyPage: {
        title: 'Buy your page',
        done: 'Your page is bought',
        body: 'Selling opens once your page is bought, so nothing is left to pay after you set up payments.',
        button: (price: Money) => `Buy for ${price}`,
        note: 'You pay on a secure checkout page, then come back here.',
        /** No price to show: buy from Publish instead. */
        fromPublish: 'Buy your page from Publish',
      },
      sellerTerms: {
        title: 'Agree to the Seller terms',
        done: 'Seller terms agreed',
        feeIntro: (price: Money) =>
          `Levuche takes a small fee on each sale, only when you sell. For a sale at ${price}:`,
        /** The box: "I’m 18 or over and agree to the [Seller terms] and the [Levuche Terms]". */
        box: {
          before: 'I’m 18 or over and agree to the',
          sellerTerms: 'Seller terms',
          and: 'and the',
          levucheTerms: 'Levuche Terms',
        },
        button: 'Agree and continue',
      },
      payments: {
        title: 'Set up payments with Stripe',
        done: 'Payments set up',
        body: 'Stripe checks who you are and where to send your money. It takes about 5 to 10 minutes; you can leave and come back.',
      },
      contact: {
        title: 'Add your contact email',
        done: 'Contact email added',
        body: 'Buyers write to it about an order or a refund. They see it at checkout and on their order page.',
      },
      /**
       * The contact step while Buildbase asks who sells (#1554), before
       * payments. Not on a board yet.
       */
      whoSells: {
        title: 'Say who sells',
        done: 'Who sells added',
        body: 'Your receipts name who sells, by law. Add your legal or business name and the email buyers write to. Payments uses the same name, so it isn’t asked again.',
      },
      policies: {
        title: 'Add your Terms, Refund and Privacy policies',
        done: 'Policies added',
        body: 'Buyers read these before they pay. Start from our text for downloads and change what you need.',
        terms: 'Terms',
        refund: 'Refund policy',
        privacy: 'Privacy policy',
        written: 'Written',
        notWritten: 'Not written yet',
        draft: 'Draft, not published yet',
        button: 'Write your policies',
      },
      firstProduct: {
        title: 'Add your first product',
        done: 'First product added',
        body: 'Add what you’ll sell, then put it on sale. A draft doesn’t count yet. Its price is set with the product, and your page always shows that price.',
        button: 'Add a product',
      },
    },
    ready: {
      line: 'Your page can sell. Add a Featured product section and put it on sale.',
      button: 'Edit your page',
      selling:
        'Your page can sell, and your products are on it. See how it’s selling in Overview.',
      sellingButton: 'Go to Overview',
    },
    /**
     * Anyone but the page's owner: no checklist, no box. Only the owner
     * agrees and connects the account that gets paid (decided in #431).
     */
    noBillingRights: {
      title: (owner: string | null) =>
        owner
          ? `Ask ${owner}, the page’s owner, to set up selling.`
          : 'Ask the page’s owner to set up selling.',
      body: 'Only the owner can agree to the Seller terms and set up payments.',
    },
    /*
     * Not on the board, added with the page (#187): the words around the
     * Seller terms shown on the page, the fee example's fallback, what
     * Agree answers, and the page's own states.
     */
    /** The Seller terms' own text, shown on the page under the box. */
    termsText: {
      summary: 'Read the Seller terms',
      version: (version: string) => `Version ${version}`,
    },
    /** The terms couldn't be shown as published: nothing to agree to. */
    termsCantShow:
      'The Seller terms can’t be shown right now, so you can’t agree yet. Try again later.',
    /** No fee example can be worked out (no rule or estimate to hand). */
    feeCantShow:
      'Levuche takes a small fee on each sale, only when you sell. The fee for a sale can’t be shown right now.',
    /** What Agree answers, back on the page. */
    /** Agreed while who sells comes next (#1554). Not on a board yet. */
    agreedWhoSells: 'Seller terms agreed. Next, say who sells.',
    outcome: {
      agreed: 'Seller terms agreed. Next, set up payments with Stripe.',
      changed:
        'The Seller terms changed while you were reading, so nothing was agreed. Read them again, then agree.',
      unticked: 'Tick the box to agree, then press Agree and continue.',
      failed: 'That didn’t go through. Try again.',
    },
    /** The checklist couldn't be read: nothing is ticked or offered. */
    cantCheck:
      'Can’t check selling for this page right now. Try again in a minute.',
    /** Staff turned selling off for this page (sites.selling_allowed). */
    notOpen: 'The Levuche team turned selling off for this page.',
    /** The payments step's seller screen, once the terms are agreed. */
    paymentsLater: 'Agree to the Seller terms first.',
    /** The page's title for the browser tab. */
    pageTitle: 'Start selling',
  },

  /**
   * The Selling area (#1065): its own place in the menu, with a sub-menu
   * like Settings'. Each screen's name and the line under it.
   */
  area: {
    menuLabel: 'Store menu',
    groups: { selling: 'Store', setUp: 'Set up' },
    screens: {
      overview: {
        name: 'Overview',
        intro: 'How your page is selling.',
      },
      products: {
        name: 'Products',
        intro:
          'What your page sells. Open a product to change it, add its files or put it on sale.',
      },
      courses: {
        name: 'Courses',
        intro:
          'What you teach: videos, texts and quizzes, in the order you like.',
      },
      codes: {
        name: 'Discount codes',
        intro:
          'Codes buyers type before they pay, for some money off. You choose how much, on what and until when.',
      },
      orders: {
        name: 'Orders',
        intro:
          'Everything bought from your page. Find an order by buyer, email, order number, product or date, and open it to see it whole or refund it.',
      },
      requests: {
        name: 'Requests',
        intro:
          'Services buyers paid for: what they asked, when it’s due, and where you deliver it.',
      },
      bookings: {
        name: 'Bookings',
        intro:
          'Calls people booked on your page. Move one, cancel it with a full refund, or mark who came.',
      },
      members: {
        name: 'Members',
        intro:
          'Who pays for your memberships, and when they pay next. End a membership here.',
      },
      emails: {
        name: 'Emails',
        intro: 'Write to the buyers and sign-ups who said yes to your news.',
      },
      affiliates: {
        name: 'Affiliates',
        intro:
          'Let fans earn a share of the sales they bring to your page. You choose how much, and who may join.',
      },
      payouts: {
        name: 'Payouts',
        intro: 'Your balance, and every payout to your bank account.',
      },
      documents: {
        name: 'Documents',
        intro:
          'Tax forms and statements for your payments account, to download.',
      },
      details: {
        name: 'Seller details',
        intro:
          'How buyers reach you, and the details on the invoice they download.',
      },
      bank: {
        name: 'Bank account',
        intro:
          'Your payments account’s business details and the bank account your payouts go to.',
      },
      tax: {
        name: 'Tax at checkout',
        intro: 'Whether tax is worked out and added when a buyer pays.',
      },
      shipping: {
        name: 'Shipping',
        intro: 'Where you send what you sell, and what buyers pay for it.',
      },
      setup: {
        name: 'Start selling',
        intro: 'The steps before your page can sell.',
      },
    },
    left: 'Still to set up',
    /**
     * A screen that needs a page that sells, before Start selling is done:
     * the screen stays put and says what's left, instead of jumping to
     * Start selling.
     */
    pending: {
      title: 'Finish setting up to start selling',
      what: {
        overview:
          'Your sales, latest orders and payouts show here once your page can sell.',
        products:
          'Your products show here once payments are set up, so a buyer can pay for them.',
        courses:
          'You can make a course once you’ve agreed to the Seller terms.',
        codes: 'You can make discount codes once your page can sell.',
        orders: 'Orders show here once your page can sell and a buyer pays.',
        requests:
          'Requests show here once your page can sell and a buyer orders a service.',
        bookings: 'Booked calls show here once your page can sell them.',
        members: 'Your members show here once your page can sell memberships.',
        emails:
          'You can write to people here once your page can sell and someone says yes to your news.',
        affiliates:
          'You can start an affiliate program once your page can sell.',
        payouts: 'Your balance and payouts show here once payments are set up.',
        documents:
          'Tax forms and statements show here once payments are set up.',
        bank: 'Your account and bank details show here once payments are set up.',
        tax: 'You choose how tax is added at checkout once payments are set up.',
        shipping: 'You add your shipping rates once payments are set up.',
      },
      progress: (done: number, of: number) => `${done} of ${of} steps done.`,
      next: (step: string) => `Next: ${step}.`,
      button: 'Continue setup',
    },
    /**
     * A page that was selling and can't now, over each of its screens. Not
     * on a board.
     */
    stopped: {
      team: {
        title: 'The Levuche team paused selling on your page',
        body: 'Buyers can’t order for now. You can still see your orders and pay buyers back.',
      },
      account: {
        title: 'Your page can’t sell right now',
        body: 'Your payments account needs a look before buyers can order again. You can still see your orders and pay buyers back.',
        button: 'See what’s needed',
      },
    },
    /** Selling > Payouts' account line, over the balance and payouts. */
    account: {
      label: 'Payments account',
      payoutsOn: 'You can sell, and payouts go to your bank account.',
      payoutsOff: 'You can sell. Payouts are not on yet.',
      cantSell: 'Your page can’t sell right now.',
      fixBank: 'Check your bank account',
      refresh: 'Refresh',
      refreshing: 'Refreshing…',
      cantLoad: 'Can’t show your payments account right now.',
    },
    /** Selling > Tax at checkout, when there's no choice to show. */
    tax: {
      setOff:
        'No tax is added at checkout: buyers pay your prices as they are. There’s nothing to choose here for now.',
      setOn:
        'Tax is worked out and added at checkout for every sale. There’s nothing to choose here for now.',
      cantLoad: 'Can’t show your tax choice right now.',
    },
    /** Selling > Discount codes (#263). Not on a board. */
    codes: {
      cantLoad: 'Can’t show your discount codes right now.',
      tryAgain: 'Try again',
      readOnly: 'Only the owner and admins can change discount codes.',
      first: {
        title: 'Make your first discount code',
        body: 'Choose what it takes off, then share it in a post or on your page.',
        bodyReadOnly:
          'No discount codes yet. The owner or an admin can make one.',
      },
      /** The buy page couldn't be told about a change. */
      notInStep: {
        title: 'Your buy pages may not ask for a code yet',
        body: 'Your codes are saved, but we couldn’t bring your page up to date.',
      },
      title: 'Your codes',
      make: 'New code',
      /** On a code's card while it's turned on or off. */
      saving: 'Saving…',
      standing: {
        active: 'Active',
        off: 'Off',
        scheduled: 'Not started',
        ended: 'Ended',
        'used-up': 'Used up',
      },
      percent: (percent: string) => `${percent}% off`,
      amount: (money: string) => `${money} off`,
      on: {
        all: 'every product',
        /** An amount off, where the page's prices are in several currencies. */
        currency: (currency: string) => `every product priced in ${currency}`,
        one: (title: string) => title,
        some: (count: number) =>
          count === 1 ? '1 product' : `${count} products`,
      },
      used: (count: number, most: number | null) =>
        most !== null
          ? `used ${count} of ${most} times`
          : count === 0
            ? 'not used yet'
            : count === 1
              ? 'used once'
              : `used ${count} times`,
      once: 'one use for each buyer',
      dates: {
        startsAt: { ahead: 'Starts', past: 'Started' },
        endsAt: { ahead: 'Ends', past: 'Ended' },
      },
      more: (code: string) => `More for ${code}`,
      copy: 'Copy code',
      copied: 'Code copied',
      /** A link to a product's buy page with the code already typed in. */
      copyLink: (title: string) => `Copy link to ${title}`,
      copiedLink: 'Link copied',
      copiedLinkDetail: 'The code is already typed in for whoever opens it.',
      cantCopy: 'Couldn’t copy it. Select the code to copy it.',
      edit: 'Change',
      turnOff: 'Turn off',
      turnOn: 'Turn on',
      nowOff: 'Code turned off',
      nowOn: 'Code turned on',
      remove: 'Delete code',
      removed: 'Code deleted',
      removeTitle: (code: string) => `Delete ${code}?`,
      removeBody:
        'Nobody can use it any more. Orders made with it stay as they are.',
      keep: 'Keep it',
      failed: 'That didn’t save. Please try again.',
      howTitle: 'How it works',
      how: [
        'A buyer types the code on the page where they pay, and sees the new price before they do.',
        'The money off comes out of what you’d get. Shipping isn’t discounted.',
        'Codes work on downloads, calls, services and things you ship. They don’t work on tips, free things, pay what you want or a service with a deposit.',
      ],
      form: {
        newTitle: 'New discount code',
        editTitle: (code: string) => `Change ${code}`,
        code: 'Code',
        codeHint: (least: number, most: number) =>
          `${least} to ${most} letters and numbers, such as SUMMER. You can’t change it later.`,
        codeProblem: (least: number, most: number) =>
          `Use ${least} to ${most} letters and numbers. A dash can go between them.`,
        takenProblem:
          'You already have this code. Choose another, or change that one.',
        refusedCode: 'This code can’t be used. Choose another.',
        kind: 'What it takes off',
        kinds: { percent: 'A percentage', amount: 'An amount of money' },
        percent: 'Percent off',
        percentHint: (least: string, most: string, left: string) =>
          `From ${least} to ${most}. It works when at least ${left} is left to pay.`,
        percentProblem: (least: string, most: string) =>
          `Choose a whole number from ${least} to ${most}.`,
        amount: (currency: string) => `Amount off (${currency})`,
        amountHint: (left: string) =>
          `It works when at least ${left} is left to pay.`,
        amountProblem: 'Enter an amount in numbers, more than 0.',
        currency: 'Currency',
        items: 'What it works on',
        itemChoices: {
          all: 'Every product',
          some: 'Only the products I pick',
        },
        itemsPick: 'Products',
        itemsNone: 'You have no product a code works on yet.',
        itemsLoading: 'Loading your products…',
        itemsCantLoad: 'Can’t show your products right now.',
        itemsProblem: (most: number) => `Pick from 1 to ${most} products.`,
        untitled: 'A product with no name',
        /** Picked for a code before, and it can't be used on it now. */
        itemGone: 'The code doesn’t work on this any more',
        uses: 'How many times it can be used',
        usesHint: 'By all buyers together. Leave it empty for no limit.',
        usesProblem: 'Enter a whole number, 1 or more, or leave it empty.',
        once: 'Each buyer can use it once',
        onceHint: 'By the email address they buy with.',
        onceLaterHint:
          'By the email address they buy with. Orders already made with it don’t count.',
        starts: 'Starts',
        startsHint: 'Leave it empty to start now.',
        ends: 'Ends',
        endsHint: 'Leave it empty to keep it going.',
        endsProblem: 'Choose an end that’s still to come, after the start.',
        dayProblem: 'Choose a day too, or clear the time.',
        make: 'Make code',
        save: 'Save changes',
        cancel: 'Cancel',
        failed: 'Your code wasn’t saved. Please try again.',
        made: (code: string) => `${code} is ready`,
        madeDetail: 'Share it, or copy a link that has it typed in.',
        saved: 'Code saved',
      },
    },
    /** Selling > Affiliates (app#1022): the page's own programs. */
    affiliates: {
      howTitle: 'How it works',
      how: [
        'Fans join your program and share a link to your page.',
        'When someone buys through it, the fan’s share comes out of what you’d get. Levuche’s fee stays the same.',
        'The share is held for the days you set, so a refund can take it back, then it’s paid to the fan.',
      ],
      cantLoad: 'Can’t show your affiliate programs right now.',
      tryAgain: 'Try again',
      readOnly: 'Only the owner and admins can change affiliate programs.',
      /** The links open nothing while the page itself isn't live. */
      notLive: {
        title: 'Your page isn’t live yet',
        body: 'Fans can join once you publish it. Until then, your links say that joining isn’t open.',
        button: 'Go to Publish',
      },
      /** The page's own link couldn't be kept in step with a change. */
      notInStep: {
        title: 'Your page may show an older affiliate link',
        body: 'Your programs are saved, but we couldn’t bring the link on your page up to date.',
      },
      first: {
        title: 'Start your affiliate program',
        body: 'Choose the share fans earn, then send them the link to join.',
        bodyReadOnly:
          'No affiliate programs yet. The owner or an admin can start one.',
      },
      programs: 'Your programs',
      make: 'New program',
      full: 'A page can have 3 programs. Delete one to make another.',
      program: {
        open: 'Open',
        paused: 'Paused',
        pays: (percent: number) => `${percent}% of each sale`,
        fixed: (each: string) => `${each} for each one sold`,
        held: (days: number) => `held for ${days} days`,
        join: {
          open: 'anyone can join',
          approval: 'you say yes to each person',
          invite: 'only people you invite',
        },
        fans: (count: number) =>
          count === 0 ? 'no fans yet' : count === 1 ? '1 fan' : `${count} fans`,
        link: 'Link to join',
        copy: 'Copy link to join',
        pausedHint:
          'Nobody can join, and new sales don’t earn. What fans already earned is still paid.',
        more: (name: string) => `More for ${name}`,
        edit: 'Change',
        pause: 'Pause program',
        resume: 'Open again',
        remove: 'Delete program',
        failed: 'That didn’t save. Please try again.',
        nowPaused: 'Program paused',
        nowOpen: 'Program open again',
        removed: 'Program deleted',
        removeTitle: (name: string) => `Delete “${name}”?`,
        removeBody:
          'Fans can’t join it or earn from new sales. What they already earned is still paid.',
        keep: 'Keep it',
      },
      form: {
        newTitle: 'New affiliate program',
        editTitle: 'Change your program',
        name: 'Name',
        nameHint:
          'Fans see it when they join. “Friends of the page”, for example.',
        nameProblem: 'Give your program a name.',
        percent: 'Share of each sale',
        percentHint: (least: string, most: string) =>
          `From ${least} to ${most}.`,
        percentProblem: (least: string, most: string) =>
          `Choose a share from ${least} to ${most}.`,
        example: (sale: string, share: string) =>
          `On a ${sale} sale, the fan gets ${share}.`,
        hold: 'Hold the share for',
        days: (days: number) => `${days} days`,
        holdHint: 'So a refund can take it back before it’s paid.',
        holdProblem: 'Hold it for 30 days or more.',
        join: 'Who can join',
        joins: {
          open: 'Anyone with the link',
          approval: 'People I say yes to',
          invite: 'Only people I invite',
        },
        joinHints: {
          open: 'They get their own link right away.',
          approval: 'Each person waits here until you say yes.',
          invite: 'Nobody new can join with the link.',
        },
        description: 'A few words for fans',
        descriptionHint: 'What you’d like them to share, for example.',
        paid: 'Levuche pays your fans for you, through PayPal.',
        newSales:
          'A change counts for new sales. What fans already earned stays the same.',
        make: 'Start program',
        save: 'Save changes',
        cancel: 'Cancel',
        failed: 'Your program wasn’t saved. Please try again.',
        made: 'Program started',
        madeDetail: 'Send your fans its link to join.',
        saved: 'Program saved',
      },
      /** The programs' own page, at /affiliates on the page's address. */
      page: 'Your affiliate page',
      pageHint:
        'Anyone can read what your programs pay here. Your live page links to it at the bottom while a program is open.',
      copyPage: 'Copy its address',
      earned: {
        title: 'What fans earned',
        held: 'Held',
        ready: 'Ready to pay',
        paid: 'Paid',
      },
      fans: {
        title: 'Fans',
        label: 'Fans in your affiliate programs',
        noun: 'fans',
        search: 'Search fans',
        searchHint: 'Name or code',
        filters: 'Show fans by status',
        all: 'All',
        columns: {
          fan: 'Fan',
          program: 'Program',
          status: 'Status',
          joined: 'Joined',
          payPal: 'PayPal',
          earned: 'Earned',
          actions: 'Actions',
        },
        statuses: {
          pending: 'Waiting for you',
          active: 'Active',
          paused: 'Paused',
          banned: 'Removed',
        },
        payPal: { added: 'PayPal added', none: 'No PayPal address yet' },
        noName: 'No name given',
        code: (code: string) => `Code ${code}`,
        nothing: 'Nothing yet',
        none: 'No fans yet',
        noneLead:
          'Send them your link to join. They show here as soon as they do.',
        noMatch: 'No fans match',
        noMatchLead: 'Try another name or status.',
        cantLoad: 'Can’t show your fans right now.',
        more: 'More actions',
        moves: {
          approve: 'Say yes',
          pause: 'Pause',
          resume: 'Let them earn again',
          ban: 'Remove',
        },
        /** For a screen reader: which fan a button is about. */
        moveOf: (move: string, fan: string) => `${move}: ${fan}`,
        moved: {
          approve: 'They’re in, and their link works now',
          pause: 'Fan paused',
          resume: 'They earn from new sales again',
          ban: 'Removed from your program',
        },
        failed: 'That didn’t work. Please try again.',
        removeTitle: (fan: string) => `Remove ${fan}?`,
        removeBody:
          'New sales won’t earn for them, and they can’t join this program again. Levuche checks what they haven’t been paid yet before it comes back to you.',
        refuseBody:
          'They won’t get a link, and they can’t ask to join this program again.',
        keep: 'Keep them',
      },
      /** Before the Seller terms with the section on it are agreed to. */
      terms: {
        'to-agree':
          'The Seller terms now cover affiliate programs. Once the page’s owner agrees to them, you can start one here.',
        'not-published':
          'Affiliate programs aren’t open yet. The Seller terms for them are on the way.',
        title: {
          'to-agree': 'Agree to the new Seller terms first',
          'not-published': 'Not open yet',
        },
        button: 'See the new terms',
      },
      /** Read after the count in Selling's menu. */
      waiting: 'waiting for you',
    },
    /** Selling > Shipping (#349). */
    shipping: {
      notOffered: 'Your page doesn’t sell shipped products yet.',
      /** Over the rates: what decides where a product can go. */
      lead: 'Add up to 5 rates. A buyer picks one when they pay, and can only pick a country that every rate covers. So give each rate the same countries: “Standard” and “Express” work side by side, but one rate for your country and another for abroad would leave no country both cover.',
      duties:
        'Orders to another country may be charged import duties when they arrive. The buyer pays them.',
      countries: (list: string) => `Buyers can order from: ${list}.`,
      none: 'Your rates share no country, so nobody can order. Give each rate the same countries.',
      addFirst: 'Add a rate to start selling products you ship.',
      /** Before a line, when the rates are in more than one currency. */
      inCurrency: (currency: string) => `For products priced in ${currency}:`,
      cantLoad: 'Can’t check where your rates reach right now.',
      readOnly: 'Only the owner and admins can change shipping.',
    },
    /** Bank account and Documents are the owner's (connectPayouts). */
    ownerOnly: {
      /** After either line, when the owner's name is known. */
      ask: (owner: string) => `Ask ${owner}.`,
      bank: 'Only the page’s owner can see and change the bank account.',
      documents:
        'Only the page’s owner can see the payments account’s documents.',
    },
    /** The yearly limit on Levuche's fee, on Overview (fee-year.ts). */
    feeYear: {
      title: 'Levuche’s fee this year',
      paid: (paid: Money, most: Money) => `${paid} of ${most}`,
      notStarted: (most: Money) =>
        `Levuche never takes more than ${most} a year from this page. After that its fee is 0% until your next year. Your year starts with your first paid sale.`,
      /** Then the day the year ends, and a full stop. */
      counting: (most: Money) =>
        `Once you’ve paid ${most}, Levuche’s fee is 0% until`,
      reached:
        'You’ve paid the most Levuche takes in a year. Its fee on your sales is 0% until',
      stripe: 'Stripe’s card fee isn’t part of this.',
    },
    latest: {
      title: 'Latest orders',
      all: 'See all orders',
      none: 'No orders yet. They show here as soon as a buyer pays.',
      cantLoad: 'Can’t show your latest orders right now.',
    },
  },

  /** Selling > Members (#386). Not on a board. */
  members: {
    label: 'Members',
    all: 'All',
    filtersLabel: 'Members by how they stand',
    groups: {
      active: 'Active',
      trial: 'Free trial',
      'payment-failed': 'Payment failed',
      ending: 'Ending',
      ended: 'Ended',
    },
    columns: {
      member: 'Member',
      tier: 'Tier',
      next: 'Next payment',
      status: 'Status',
      end: 'End the membership',
    },
    every: MEMBERSHIP_LINES.every,
    movesTo: (tier: string) => `Then moves to ${tier}`,
    noDate: 'Waiting for a payment',
    ends: 'Ends',
    ended: 'Ended',
    none: 'No members yet',
    noneLead: 'When someone joins your membership, they show here.',
    noneHere: 'Nobody here right now',
    cantLoad: 'We can’t read your members right now.',
    tryAgain: 'Try again',
    more: (count: number) =>
      `Showing your ${count} newest members. Older ones are in Orders.`,
    end: {
      button: 'End',
      open: (name: string) => `End ${name}’s membership`,
      title: 'End this membership?',
      who: (name: string, tier: string) => `${name}, ${tier}`,
      later:
        'When this period ends: they keep what they paid for until then and aren’t charged again.',
      now: 'Now: they lose the membership at once and aren’t charged again.',
      refund:
        'Ending it gives no money back. To give back what they paid, refund it in',
      order: 'their order',
      /** On the button while it's sent. */
      ending: 'Ending…',
      nowButton: 'End it now',
      laterButton: 'End it when the period ends',
      endedNow: 'The membership ended',
      endsLater: 'It ends when this period does',
      failed: 'That didn’t go through, so nothing changed. Try again.',
    },
  },

  /** Selling > Bookings (#372). Not on a board; the list is Buildbase's. */
  bookings: {
    /** Paid after their hold ran out, when the time was full. */
    overbooked: (count: number) =>
      count === 1
        ? 'One booking took a time that was already full. Move it or cancel it: the buyer is told by email.'
        : `${count} bookings took a time that was already full. Move or cancel them: each buyer is told by email.`,
    /** The calendar and links of every call (#265). */
    setup: {
      title: 'Your calendar',
      lead: 'Connect the calendar you use, so nobody books a call while you’re busy.',
      names: {
        google: 'Google Calendar',
        microsoft: 'Outlook calendar',
        zoom: 'Zoom',
      },
      connect: (name: string) => `Connect ${name}`,
      connected: (name: string, as: string | null) =>
        as ? `${name} is connected as ${as}.` : `${name} is connected.`,
      broken: (name: string) =>
        `${name} stopped working. Until you connect it again, buyers can book while you’re busy.`,
      brokenZoom:
        'Zoom stopped working. Connect it again, so your calls get their links.',
      again: 'Connect again',
      busy: 'Hide times when I’m busy',
      busyHint: 'Buyers never see what’s in your calendar.',
      write: 'Add booked calls to this calendar',
      disconnect: (name: string) => `Disconnect ${name}`,
      disconnectTitle: (name: string) => `Disconnect ${name}?`,
      disconnectLine:
        'Buyers will see times when you’re busy. Calls already in your calendar stay there.',
      disconnectZoom:
        'New calls won’t get a Zoom link. Calls already booked keep theirs.',
      /** Back from the calendar's own page. */
      answer: {
        connected: 'Connected.',
        denied: 'Nothing was connected. You can try again when you like.',
        failed: 'That didn’t work, so nothing was connected. Try again.',
      },
      cantLoad: 'Can’t show your calendar and meeting links right now.',
      retry: 'Try again',
      meeting: {
        title: 'Links for your calls',
        lead: 'Buyers get the link on their order page once they’ve booked.',
        choices: {
          none: {
            label: 'Each call has its own link or place',
            hint: 'You add it to the call, under Products.',
            first: undefined,
          },
          link: {
            label: 'The same link for every call',
            hint: 'Take the link off each call, or buyers see both.',
            first: undefined,
          },
          google_meet: {
            label: 'A new Google Meet link for each call',
            hint: undefined,
            first: 'Connect Google Calendar first.',
          },
          microsoft_teams: {
            label: 'A new Teams link for each call',
            hint: 'Needs a work or school account.',
            first: 'Connect your Outlook calendar first.',
          },
          zoom: {
            label: 'A new Zoom link for each call',
            hint: undefined,
            first: 'Connect Zoom first.',
          },
        },
        link: 'Meeting link',
        backup: 'Backup link',
        backupHint: 'Buyers get this one if a new link can’t be made.',
        missing: 'Add the link buyers join with.',
        wrong: 'Paste the whole link. It starts with https://.',
        save: 'Save',
        saved: 'Saved.',
        stopped:
          'New calls get no link right now. Connect the account again, or choose another way.',
      },
    },
    feed: {
      title: 'Add your bookings to your calendar',
      lead: 'Your calendar app can read your bookings from a private address: the time, the call’s name and the buyer’s first name. In the app, choose to add a calendar by its address or URL and paste it. Most apps look for changes every few hours.',
      keepPrivate:
        'Keep it to yourself: anyone with this address can see these bookings. A new address ends this one.',
      make: 'Make an address',
      again: 'Make a new address',
      end: 'Turn it off',
      /** The calendar's name in the app, by the page's address. */
      calendar: (page: string) =>
        page ? `Levuche bookings: ${page}` : 'Levuche bookings',
      event: (title: string, buyer: string) =>
        [title || 'Booked call', buyer].filter(Boolean).join(' with '),
    },
  },

  /** Selling > Emails (#279): writing to buyers. Not on a board. */
  buyerEmails: {
    write: 'Write an email',
    who: 'Who gets it',
    everyone: (people: number) => `Everyone who said yes (${people})`,
    signups: (people: number) => `Signed up on your page (${people})`,
    product: (title: string, people: number) =>
      `Bought ${title || 'a product'} (${people})`,
    whoHint: (max: number) =>
      `Buyers who ticked “Email me news”, and people who signed up for your news on your page and confirmed it by email. Anyone who stopped your emails is left out. One email goes to ${max} people at most, the latest first.`,
    olderOrders: (max: number) =>
      `Only your latest ${max} orders are counted here.`,
    subject: 'Subject',
    body: 'Message',
    bodyHint:
      'Plain text. Web addresses become links. We add your contact details and a link to stop these emails. Replies go to your contact email.',
    test: 'Send me a test',
    testing: 'Sending…',
    tested: (email: string) => `Test sent to ${email}.`,
    send: 'Send email',
    confirm: {
      title: 'Send this email?',
      people: (people: number) =>
        people === 1 ? 'It goes to 1 person.' : `It goes to ${people} people.`,
      undo: 'Sending starts in about 5 minutes. Until then you can cancel it.',
      limit: (day: number, month: number) =>
        `You can send ${day} email a day, and ${month} in 30 days.`,
      button: 'Send email',
      cancel: 'Keep writing',
    },
    queued:
      'Your email starts sending in about 5 minutes. You can cancel it below until then.',
    problems: {
      empty: 'Write something here.',
      'too-long': 'Make this shorter.',
      'one-line': 'Keep the subject on one line.',
      'double-braces': 'Take out {{ and }}: they don’t arrive as typed.',
    },
    refused: {
      day: 'You’ve sent an email in the last day. Try again tomorrow.',
      month:
        'You’ve sent as many emails as you can in 30 days. Try again later.',
      nobody: 'Nobody would get this email yet.',
      changed:
        'Who gets this email changed while you were writing. Check the number, then send it.',
      failed: 'That didn’t go through. Try again.',
      testFailed: 'The test didn’t go. Try again in a few minutes.',
      fix: 'Nothing was sent. Fix what’s marked.',
      notNow: 'Emails can’t be sent from this page right now.',
    },
    nobody: {
      title: 'Nobody to write to yet',
      body: 'The buy page asks each buyer whether you may email them, and people who sign up for your news on your page get an email to confirm. Those who say yes show here. Anyone from before isn’t included, and neither are free downloads.',
    },
    needsLive: 'Publish your page first: emails go out only while it’s live.',
    address: {
      title: 'Add your address first',
      body: 'Emails like these need your business or postal address in them, so buyers know who’s writing. Buyers see it at checkout too.',
      button: 'Add your address',
    },
    cantLoad: 'Can’t show your buyers right now. Try again in a minute.',
    sentTitle: 'Your emails',
    none: 'No emails yet.',
    status: {
      queued: 'Starts soon',
      sending: 'Sending',
      sent: 'Sent',
      cancelled: 'Cancelled',
      stopped: 'Stopped',
    },
    progress: (sent: number, people: number) =>
      `Sent to ${sent} of ${people} people`,
    progressNote:
      'Anyone who was refunded, stopped your emails or can’t be reached is left out.',
    cancel: 'Cancel email',
    stop: 'Stop sending',
    stopTitle: 'Stop this email?',
    stopBody:
      'Anyone who hasn’t got it yet won’t. Copies already sent can’t be taken back.',
    stopKeep: 'Keep sending',
    stopped: 'Stopped. Nobody else gets that email.',
    stopLate: 'That email had already finished.',
    showBody: 'Read the message',
  },

  /** Deleting a page that sold, or may have: Settings, More. */
  deletePage: {
    sold: 'People got something from this page, so it can’t be deleted.',
    soldNext:
      'Want to stop? Take your products off your pages, or write to us at',
    justSold: 'Someone just bought from it, so it can’t be deleted.',
    justSoldNext: 'Write to us at',
    busy: 'We can’t check that right now.',
    tryAgain: 'Try again',
  },
  /**
   * How buyers reach the seller (Settings > Selling): shown at checkout
   * and on the order page. Not on a board yet.
   */
  sellerContact: {
    title: 'Contact details',
    lead: 'Buyers see these at checkout and on their order page, and can write to you about an order or a refund.',
    email: 'Email buyers write to',
    address: 'Address buyers see (optional)',
    addressHint:
      'Your business or postal address, where your country asks sellers to show one.',
    /*
     * Who sells by law (#1554), in the same form. Not on a board yet. The
     * lead says who reads them, as the issue asks.
     */
    legalName: 'Legal or business name',
    legalNameOptional: 'Legal or business name (optional)',
    legalNameHint:
      'The name on your ID, or your business’s registered name. Buyers see it on their receipt and order page, beside your page’s name.',
    sellAs: 'You sell as',
    person: 'A person',
    business: 'A business',
    whoReads:
      'Buyers see your legal name and address on their receipt and order page, and the address at checkout too. Each sale keeps them as they were the day it was paid, so a receipt always names who sold it.',
    addressGoods: 'Needed before you sell something you ship.',
    /** Saved here, but payments didn't take it. */
    notPassed:
      'Saved here, but your payments account didn’t take the change. Save again in a moment.',
    /** Payments refused the name: say what to fix. */
    notTaken: 'Your payments account didn’t take that. Fix what’s marked.',
    readOnly: 'Only the owner and admins can change these.',
    save: 'Save contact details',
    saving: 'Saving…',
    saved: 'Saved. Buyers see them once you publish.',
    fix: 'Nothing changed. Fix what’s marked.',
  },

  /**
   * The seller's invoice details (#799), on Selling > Seller details: what
   * Buildbase prints on the invoice a buyer downloads from the order page.
   */
  sellerInvoicing: {
    title: 'Invoice details',
    lead: 'Your legal name and address go on the invoice buyers download from their order page. Until you add them, buyers can’t download one.',
    readOnly: 'Only the owner and admins can change these.',
    notYet: 'You can add these once payments are set up.',
  },

  /**
   * The files a download gives buyers (#779), under the products in Start
   * selling and Settings > Selling: one row per download, opened to
   * upload files and publish them.
   */
  downloadFiles: {
    title: 'Files buyers download',
    lead: 'Upload the files for each download, then publish them. Buyers get the files you publish on their order page, and every later version you publish too.',
    none: 'Make a download in your products and save it. It shows here so you can add its files.',
    refresh: 'Check for new products',
    cantLoad: 'Can’t show your downloads right now. Try again in a moment.',
    status: (status: string) =>
      status === 'published'
        ? 'On sale'
        : status === 'draft'
          ? 'Draft'
          : status === 'unlisted'
            ? 'Hidden'
            : status === 'pending_review'
              ? 'Waiting'
              : 'Not on sale',
    untitled: 'Untitled download',
    noFilesYet:
      'This download gives no files yet. Add files to it, then upload them and publish.',
    addFiles: 'Add files to this download',
    adding: 'Adding…',
    cantAdd: 'Couldn’t add files to this download. Try again.',
    readOnly: 'Only the owner and admins can change a download’s files.',
    loading: 'Loading…',
    refreshFiles: 'Refresh files',
    checking:
      'A file you just uploaded shows here once it has been checked. This page looks again by itself.',
  },

  /** The Products tab's table and a product's sheet (#1035). */
  productsTable: {
    label: 'Your products',
    search: 'Search products',
    searchHint: 'Search by name, price or status',
    newProduct: 'New product',
    /** Shown when the page's selling has a tip product type (#361). */
    newTip: 'New tip',
    /** Shown when the page's selling has a free download type (#365). */
    newFree: 'New free download',
    /** Shown when the page's selling has a shipped product type (#349). */
    newShipped: 'New shipped product',
    /** Shown when the page's selling has a call type (#369). */
    newCall: 'New call',
    /** Shown when the page's selling has a service type (#348). */
    newService: 'New service',
    /** Shown when the page's selling has a membership type (#346). */
    newMembership: 'New membership',
    filtersLabel: 'Show products',
    all: 'All',
    statuses: {
      published: 'On sale',
      unlisted: 'Link only',
      draft: 'Draft',
      pending_review: 'Waiting for review',
      rejected: 'Turned down',
      archived: 'Archived',
    } as Record<string, string>,
    /** Each type's name until Buildbase's own names have loaded. */
    types: {
      download: 'Download',
      'free-download': 'Free download',
      tip: 'Tip',
      call: 'Call',
      physical: 'Shipped product',
      service: 'Service',
      membership: 'Membership',
    } as Record<string, string>,
    columns: {
      product: 'Product',
      type: 'Type',
      price: 'Price',
      status: 'Status',
      onPage: 'On your page',
      sold: 'Sold (12 months)',
    },
    noun: 'products',
    more: (n: number) =>
      `Showing your first ${n} products. Search to find the others.`,
    notOnPage: 'Not on your page',
    free: 'Free',
    /** A free product's claims (#365): people who claimed, never subscribers. */
    claimed: (count: number) =>
      count === 1 ? '1 person claimed' : `${count} people claimed`,
    noPrice: 'No price yet',
    soldUnknown: '–',
    untitled: 'Untitled product',
    none: 'No products yet',
    noneLead:
      'Make your first product, then show it in a section of your page.',
    noMatch: 'No products like that',
    noMatchLead: 'Try other words, or choose All.',
    cantLoad: 'Can’t show your products right now. Try again in a moment.',
    tryAgain: 'Try again',
    open: (title: string) => `Open ${title}`,
    readOnly: 'Only the owner and admins can change products.',
    sheet: {
      close: 'Close',
      newTitle: 'New product',
      newTipTitle: 'New tip',
      newFreeTitle: 'New free download',
      newShippedTitle: 'New shipped product',
      newCallTitle: 'New call',
      /**
       * The first step of a new call (#369): its name, its price and the time
       * zone its hours are in, which the creator picks themselves.
       */
      call: {
        lead: 'A call or session buyers book by picking a time. Name it, set its price and choose your time zone; next you set its hours and where you meet.',
        name: 'Name',
        nameHint: 'What buyers read, like “Portfolio review”.',
        nameProblem: 'Give it a name.',
        /** The price (#369): Buildbase saves no call without one. */
        price: (currency: string) => `Price in ${currency}`,
        priceHint: 'What a buyer pays for one call. You can change it next.',
        priceFree: 'Type 0 for a free call.',
        priceProblem: 'Type the price as a number.',
        priceNotFree: 'Type a price above 0.',
        zone: 'Your time zone',
        zoneHint: 'Your hours are in this time zone. Buyers see theirs.',
        zoneChoose: 'Choose your time zone',
        zoneProblem: 'Choose the time zone your hours are in.',
        takeZone: (zone: string) => `Use ${zone}`,
        thisDevice: (zone: string) => `This device is set to ${zone}.`,
        next: 'Next: hours and place',
        saving: 'Making it…',
        /** Followed by Buildbase's own reason. */
        failed: 'Couldn’t make the call.',
        /** What it starts with, said before it's made. */
        starts: (rules: string) =>
          `It starts as a draft: half an hour long, weekdays 9 to 5. ${rules} You can change all of it next.`,
      },
      newServiceTitle: 'New service',
      newMembershipTitle: 'New membership',
      /**
       * What kind of product the sheet holds (#365): a download and a free
       * download are kinds of their own, and one never becomes the other.
       */
      kind: {
        download:
          'Sold for a price. To give a download away for a name and email, make a New free download instead: a product can’t switch between the two later.',
        free: 'Given away for a name and email, in a Free download section of your page. A free download stays free: to sell one, make a New product.',
        /** A call (#369): where the place goes, since the form has no name for it. */
        call: 'Buyers pick a time from your hours in a Booking section of your page. Under “What a buyer gets”, add the meeting link, or a message with the place: only people who book see it.',
        /** A tip (#1280): what fans see, as New free download has its line. */
        tip: 'Fans choose what to pay, with an optional private message, in a Tip jar section of your page.',
        /** Something the creator posts (#349). */
        shipped:
          'Something you post yourself, like a shirt or a print. Add sizes or colours under options, each with its own price and how many you have.',
        /** Custom work (#348). */
        service:
          'Work you do for one buyer after they pay, such as a review or a portrait. Give it up to 3 packages and a delivery time, then add your questions beside this form once it’s saved.',
        /** A membership (#346). */
        membership:
          'Fans pay every month or every year, and get what you promise for as long as they pay.',
      },
      /** A price its kind of product can't take (#365), and what to do. */
      crossed: {
        'free-download':
          'This download has a free price, but a download can’t be given away: people in some countries can’t get it. Make a New free download to give it away, and give this one a price or delete it.',
        paid: 'A free download can’t have a price. To sell this, make a New product with a price.',
      },
      files: 'Files buyers download',
      // The list is the page's whole file library (the seller's files),
      // while a release is this product's own: seen on live, one product
      // listing another's file, with nothing saying why.
      filesLead:
        'Upload the files, then publish them in a release. The list holds every file uploaded for your page. Buyers of this product get only the files in its releases, on their order page.',
      filesAfterSave: 'Save the product first, then add its files here.',
      /** The product was saved, but its files couldn't be kept (#1597). */
      filesLost: 'Saved, but its files came off',
      filesLostFix:
        'Press Add files to this download to put them back. What you uploaded is still there.',
      aside: 'Where it shows and its files',
      /** A shipped product's side of the sheet (#349). */
      shipping: 'Shipping',
      shippingLead:
        'Your rates say where it goes and what sending it costs. They’re the same for everything you ship.',
      openShipping: 'Open Shipping',
      noType: 'Can’t open the product form right now. Try again in a moment.',
      loading: 'Loading…',
      cantLoad: 'Can’t show this product right now. Try again in a moment.',
      onPage: 'On your page',
      /**
       * Not in any section yet (#1280): the sections that take this kind of
       * product, by their names in the editor.
       */
      notOnPage: {
        download:
          'Not on your page yet. Add a Featured product or Product in a list section in the editor and pick it there.',
        free: 'Not on your page yet. Add a Free download section in the editor and pick it there.',
        tip: 'Not on your page yet. Add a Tip jar section in the editor and pick it there.',
        shipped:
          'Not on your page yet. Add a Featured product or Product in a list section in the editor and pick it there.',
        call: 'Not on your page yet. Add a Booking section in the editor and pick it there.',
        service:
          'Not on your page yet. Add a Service section in the editor and pick it there.',
        membership:
          'Not on your page yet. Add a Membership section in the editor and pick it there.',
      },
      /**
       * The same, for a draft: a section's list offers only products that
       * are on sale, so publishing comes first.
       */
      notOnPageDraft: {
        download:
          'Not on your page yet. Publish it first, then add a Featured product or Product in a list section in the editor and pick it there.',
        free: 'Not on your page yet. Publish it first, then add a Free download section in the editor and pick it there.',
        tip: 'Not on your page yet. Publish it first, then add a Tip jar section in the editor and pick it there.',
        shipped:
          'Not on your page yet. Publish it first, then add a Featured product or Product in a list section in the editor and pick it there.',
        call: 'Not on your page yet. Publish it first, then add a Booking section in the editor and pick it there.',
        service:
          'Not on your page yet. Publish it first, then add a Service section in the editor and pick it there.',
        membership:
          'Not on your page yet. Put it on sale first, then add a Membership section in the editor and pick it there.',
      },
      openEditor: 'Open the editor',
      /** A membership's own form (#346, #382). */
      membership: {
        name: 'Name',
        nameHint: 'What fans read, like “The studio club”.',
        nameProblem: 'Give it a name.',
        summary: 'In a few words',
        tiers: 'Tiers',
        tiersLead: (most: number) =>
          `Give it 1 to ${most} tiers, the lowest first. A higher tier also sees everything the lower ones do.`,
        tier: (n: number) => `Tier ${n}`,
        tierName: 'Tier name',
        tierMissing: 'Name this tier.',
        tierSame: 'Another tier has this name.',
        month: (currency: string) => `Price a month, in ${currency}`,
        monthProblem: 'Type a price above 0, like 5 or 7.50.',
        year: (currency: string) => `Price a year, in ${currency}`,
        yearHint: 'Leave it empty to sell this tier by the month only.',
        yearProblem: 'Type a price above 0, or leave it empty.',
        perks: 'What members get, one on each line',
        perksProblem: (most: number, long: number) =>
          `Up to ${most} lines, each up to ${long} characters.`,
        add: 'Add a tier',
        full: (most: number) => `That’s ${most} tiers, the most you can have.`,
        up: (name: string) => `Move ${name} up`,
        down: (name: string) => `Move ${name} down`,
        remove: (name: string) => `Remove ${name}`,
        /** Under the tiers, once it has been on sale. */
        keep: 'Members who already pay keep their price and their tier, even when you change or remove them here.',
        trial: 'Free trial',
        trialHint:
          'Fans give their card when they join and pay when the trial ends, unless they cancel.',
        trialDays: 'Free days',
        trialProblem: (most: number) =>
          `Type a whole number from 1 to ${most}.`,
        welcome: 'Welcome message',
        welcomeHint: 'Members read it when they join. Nobody else sees it.',
        community: 'Invite link',
        communityHint:
          'Such as a link to your group chat. Only members see it. Someone who leaves keeps their place there until you remove them yourself.',
        communityProblem: 'Paste the whole link, starting with https://.',
        refunds: 'Refunds',
        refundsHint:
          'What fans read before they pay, beside your Refund policy.',
        /** The buttons: a draft, then on sale. */
        save: 'Save draft',
        saveLive: 'Save changes',
        saving: 'Saving…',
        publish: 'Put on sale',
        publishHint:
          'Then add a Membership section to your page and pick it there. Fans see it once you publish your page.',
        unpublish: 'Take off sale',
        unpublishHint:
          'Nobody new can join. You choose what happens to the people who are members now.',
        /** Take off sale while it has members (#386). */
        off: {
          title: 'Take it off sale?',
          count: (members: number) =>
            members === 1
              ? '1 person is a member and pays for it.'
              : `${members.toLocaleString('en')} people are members and pay for it.`,
          /** When the number couldn’t be read. */
          some: 'People may be members and pay for it.',
          new: 'Nobody new can join.',
          end: 'End their memberships too',
          endHint:
            'Each keeps what they paid for until that month or year ends, and isn’t charged again. Someone whose last payment was refused loses it now.',
          stay: 'They stay members and go on paying, until they cancel or you end them in Members. You still owe them what you promised.',
          keep: 'Keep it on sale',
          go: 'Take off sale',
          going: 'Taking it off sale…',
          ending: 'Ending memberships…',
          again: 'End their memberships',
          /** It's off sale, but the rest didn't happen. */
          failed:
            'It’s off sale, but their memberships didn’t end. Try again, or end them in Members.',
          ended: (count: number) =>
            count === 1
              ? '1 membership is ending'
              : `${count.toLocaleString('en')} memberships are ending`,
          rest: 'The memberships will be ended within a day',
        },
        deleteDraft: 'Delete draft',
        /** Followed by Buildbase's own reason. */
        failed: 'Couldn’t save that.',
        fix: 'Fix what’s marked above, then save again.',
        readOnly: 'Only the owner and admins can change this.',
      },
      /** A service's deposit and questions (#348), beside its form. */
      service: {
        title: 'Deposit and questions',
        saveFirst: 'Save the service first, then add your questions here.',
        lead: 'Buyers answer your questions before they pay. Only you and your admins see the answers.',
        notReady:
          'This can’t go on sale yet. Give it 1 to 3 packages with their own names, a fixed price each in one currency, and a delivery time of 1 to 60 days.',
        deposit: 'Take a deposit',
        depositHint:
          'Buyers pay part now. You ask for the rest when the work is ready.',
        percent: 'Deposit, as a percent of the price',
        percentProblem: (least: number, most: number) =>
          `Type a whole number from ${least} to ${most}.`,
        questions: 'Questions for the buyer',
        /** What may not be asked, as the Seller terms say. */
        dontAsk:
          'Ask only what you need to do the work. Don’t ask for passwords, card or bank details, ID numbers or health details.',
        none: 'No questions yet. Buyers give only their name and email.',
        add: 'Add a question',
        full: (most: number) =>
          `That’s ${most} questions, the most you can ask.`,
        remove: 'Remove',
        removeOne: (label: string) => `Remove the question “${label}”`,
        question: (n: number) => `Question ${n}`,
        label: 'Question',
        help: 'Help text (optional)',
        kind: 'Answer',
        kinds: {
          text: 'A short answer',
          longText: 'A long answer',
          choice: 'Pick one',
          link: 'A link',
        },
        options: 'Choices, one on each line',
        required: 'Buyers must answer it',
        problem: {
          label: 'Write the question.',
          options: (least: number, most: number) =>
            `Write ${least} to ${most} different choices.`,
        },
        /** The form beside it keeps what it opened with, so it goes first. */
        formFirst:
          'Save your changes in the form first: saving here opens it again as saved.',
        save: 'Save deposit and questions',
        saving: 'Saving…',
        failed: 'Couldn’t save that. Check it and try again.',
      },
      /**
       * The toast after a change in the sheet (#1040): what changed, in
       * the status column's own words (`productChange`).
       */
      changed: {
        saved: 'Saved',
        onSale: 'On sale',
        linkOnly: 'Link only',
        offSale: 'Taken off sale',
        archived: 'Archived',
        review: 'Waiting for review',
      },
      deleted: 'Product deleted',
    },
  },

  /**
   * Selling > Requests (#395): custom work buyers paid for, for the owner
   * and admins. Not on a board yet.
   */
  requests: {
    label: 'Your requests',
    filtersLabel: 'Show requests',
    all: 'All',
    groups: {
      new: 'New',
      'in-progress': 'In progress',
      'due-soon': 'Due soon',
      late: 'Late',
      delivered: 'Delivered',
      refunded: 'Refunded',
    },
    columns: {
      due: 'Due',
      service: 'Service',
      buyer: 'Buyer',
      paid: 'Buyer paid',
      status: 'Status',
    },
    none: 'No requests yet',
    noneLead: 'When a buyer orders a service, what they asked for shows here.',
    noneHere: 'Nothing here right now',
    noun: 'requests',
    cantLoad: 'We can’t read your requests right now.',
    tryAgain: 'Try again',
    more: (count: number) =>
      `Showing requests among your ${count} latest orders. Older ones are in Orders.`,
    open: (title: string) => `Open ${title}`,
    back: 'All requests',
    gone: 'We can’t find that request on this page.',
    paidOf: (paid: Money, total: Money) => `${paid} of ${total}`,
    detail: {
      answers: 'What they asked for',
      noAnswers: 'You asked no questions, or the answers were deleted.',
      answersKept:
        'Only you and your admins see these. They’re deleted 180 days after you deliver or refund.',
      buyer: 'Buyer',
      email: 'Email',
      package: 'Package',
      paidOn: 'Paid on',
      due: 'Due by',
      started: 'Started',
      delivered: 'Delivered',
      yourNote: 'Your note',
      yourLink: 'Your link',
      yourFile: 'Your file',
      disputed:
        'This buyer’s bank is looking into the payment. The money may go back.',
      partlyRefunded: (amount: Money) =>
        `You refunded ${amount} of this order.`,
      notYours: 'Only the owner and admins can work on requests.',
    },
    start: {
      title: 'Start',
      lead: 'The buyer’s order page then says you’re working on it.',
      note: 'Note to the buyer (optional)',
      button: 'Start this request',
      done: 'Started',
    },
    deliver: {
      title: 'Deliver',
      lead: 'Add a file, a link or a note. The buyer gets an email with a link to their order page, where it all is.',
      file: 'File',
      fileHint: (size: string, types: string) =>
        `One file, up to ${size}: ${types}. For anything bigger, share a link.`,
      link: 'Link',
      linkHint: 'Starts with https://. Make sure the buyer can open it.',
      note: 'Note to the buyer (optional)',
      restFirst: (left: Money) =>
        `${left} is still to pay. Charge it first if you want it before the buyer gets your work.`,
      button: 'Deliver to the buyer',
      done: 'Delivered',
    },
    replace: {
      title: 'Replace the file',
      lead: 'You can do this once. The buyer’s order page then gives the new file. No email is sent.',
      button: 'Replace the file',
      done: 'File replaced',
      used: 'You already replaced this file once.',
    },
    charge: {
      title: 'The rest to pay',
      lead: (left: Money) =>
        `${left} is left to pay. It’s charged to the card the buyer used. They agreed to that only once the work is ready, so charge it then.`,
      failedLead: (left: Money) =>
        `The buyer’s card was refused for the last ${left}. They can pay it on their order page, or you can try the card again.`,
      button: (left: Money) => `Charge ${left}`,
      again: 'Try the card again',
      paid: 'The rest is paid',
      failed: 'The card was refused. The buyer will be asked to pay.',
      pending: 'The bank is still working on it. Look again in a few minutes.',
    },
    decline: {
      title: 'Can’t do it?',
      lead: (amount: Money) =>
        `The buyer gets all of their ${amount} back. This can’t be undone.`,
      start: 'Turn down and refund',
      note: 'Note to the buyer (optional)',
      confirm: (amount: Money) => `Yes, refund ${amount}`,
      cancel: 'Keep the request',
      done: 'Refunded in full',
    },
    /** Why a press did nothing. Each says what to do next. */
    problems: {
      gone: 'We can’t find that request. Go back to all requests and open it again.',
      changed: 'This request changed since you opened it. Look at it again.',
      'not-allowed': 'Only the owner and admins can work on requests.',
      unavailable: 'That didn’t go through. Try again in a moment.',
      refused: 'That can’t be done on this order now. Look at it again.',
      'some-refunded':
        'Only part of the money went back. Press refund again to send the rest.',
      'note-long': 'Keep your note to 500 characters.',
      'nothing-to-deliver': 'Add a file, a link or a note first.',
      'bad-link': 'Use a link that starts with https://.',
      'bad-file': (types: string) =>
        `That file type can’t be sent. Use ${types}.`,
      'big-file': (size: string) =>
        `That file is too big. Use one up to ${size}, or share a link.`,
      'empty-file': 'That file is empty. Choose another.',
      confirm: 'Confirm the refund first.',
    },
    /** Emails to the owner and admins. Plain text. */
    email: {
      new: {
        subject: (title: string) => `New request: ${title}`,
        body: (title: string, day: string) =>
          `A buyer paid for ${title}. It’s due by ${day}.`,
        asked: 'What they asked for:',
      },
      due: {
        subject: (title: string, day: string) => `Due ${day}: ${title}`,
        body: (title: string, day: string) =>
          `${title} is due by ${day}, and it isn’t delivered yet.`,
      },
      late: {
        subject: (title: string) => `Late: ${title}`,
        body: (title: string, day: string) =>
          `${title} was due by ${day}, and it isn’t delivered yet. The buyer’s order page says it’s late and how to write to you.`,
      },
      open: 'Open the request:',
    },
  },
  /** The orders table, on Sales and the Orders tab, and an order's sheet (#1036). */
  ordersTable: {
    label: 'Your orders',
    search: 'Search orders',
    // Short enough to show whole in the search box (seen cut off on live).
    searchHint: 'Buyer, email or order number',
    filtersLabel: 'Show orders',
    filters: {
      all: 'All',
      paid: 'Paid',
      'part-paid': 'Deposit paid',
      'partly-refunded': 'Partly refunded',
      refunded: 'Refunded',
      disputed: 'Disputed',
      /** Not on a board yet (#401): where an order that ships stands. */
      'to-ship': 'To ship',
      shipped: 'Shipped',
      delivered: 'Delivered',
    },
    columns: {
      date: 'Date',
      order: 'Order',
      product: 'Product',
      buyer: 'Buyer',
      email: 'Email',
      amount: 'Buyer paid',
      yours: 'You get',
      status: 'Status',
    },
    /** A deposit whose rest hasn't come in, or never will: "$45 of $90". */
    paidOf: (paid: Money, total: Money) => `${paid} of ${total}`,
    /**
     * A membership (#346): the order holds its first payment, and a renewal or
     * a move to another tier can cost something else.
     */
    firstTime: (amount: Money) => `${amount} the first time`,
    noun: 'orders',
    download: 'Download as a spreadsheet',
    more: (n: number) =>
      `Showing your newest ${n.toLocaleString('en')} orders. Download them, or ask us for older ones.`,
    none: 'No orders yet',
    noneLead: 'They show here as soon as a buyer pays.',
    noMatch: 'No orders like that',
    noMatchLead: 'Try other words, or choose All.',
    cantLoad: 'Can’t show your orders right now. Try again in a moment.',
    tryAgain: 'Try again',
    open: (title: string) => `Open the order for ${title}`,
    untitled: 'An order',
    sheet: {
      title: (title: string) => `Order: ${title}`,
      loading: 'Loading…',
      cantLoad: 'Can’t show this order right now. Try again in a moment.',
      bought: 'What was bought',
      buyer: 'Name',
      buyerTitle: 'Buyer',
      receipt: 'Receipt sent to',
      noEmail: 'No email given',
      paidOn: 'Paid on',
      money: 'Money',
      total: 'Buyer paid',
      /** A discount code (#263): off the price before the buyer paid. */
      discount: (code: string) => `Discount code ${code}`,
      fee: 'Levuche’s fee',
      yours: 'You get, before Stripe’s fees',
      refunded: 'Refunded',
      download:
        'Download: the buyer gets its published files on their order page',
      /** A tip's private message (#361), only beside a paid order. */
      message: 'Message from the buyer',
      messageLead:
        'Only you and your admins see it. It never shows on your page.',
      refundsMade: 'Refunds made',
      /** Under a refund the buyer's bank or Stripe sent back. */
      refundFailed: 'It didn’t go through. The buyer is still owed this.',
      refund: 'Refund',
      refundAll: (amount: string) => `Refund ${amount}`,
      refundLead: (amount: string) =>
        `This sends ${amount} back to the buyer’s card, and their downloads from this order stop working. It can’t be undone.`,
      /** Not on a board yet (#401): an order that ships, before and after. */
      refundUnsent: (amount: string) =>
        `This sends ${amount} back to the buyer’s card, shipping included. Don’t post the order after this. Your stock doesn’t go back up by itself. It can’t be undone.`,
      refundSent: (amount: string) =>
        `This sends ${amount} back to the buyer’s card, shipping included. The parcel has already gone, so ask for it back first if you want it. It can’t be undone.`,
      reason: 'Reason (optional, only you and Levuche see it)',
      cancel: 'Keep the order',
      refunding: 'Refunding…',
      refunded_toast: 'Refund sent',
      cantRefund: 'Couldn’t refund this order.',
      /** After cantRefund when no reason came back (#1040). */
      tryAgain: 'Try again in a moment.',
      nothingLeft: 'This order is fully refunded.',
      /** A membership (#346): each month or year is a payment of its own. */
      member: {
        joined: 'Joined on',
        pays: 'Member pays',
        payments: 'Payments',
        reading: 'Reading the payments…',
        cantRead: 'Can’t show the payments right now. Open this order again.',
        /** Beside a payment's date. */
        change: 'move to another tier',
        back: (amount: Money) => `${amount} refunded`,
        none: 'Nothing has been paid yet, so there’s nothing to refund. To stop the membership, end it in Members.',
        all: 'All they paid for the latest month or year is refunded.',
        refund: (amount: Money) =>
          `This sends ${amount} back to the member’s card: all they paid for the latest month or year. Their membership ends at once and their card isn’t charged again. It can’t be undone.`,
        /** One payment on its own (#386), from the list of payments. */
        one: 'Refund',
        oneOf: (amount: Money, day: string) => `Refund ${amount} of ${day}`,
        oneStays: (amount: Money) =>
          `This sends ${amount} back to the member’s card. It doesn’t end their membership. It can’t be undone.`,
        oneEnds: (amount: Money) =>
          `This sends ${amount} back to the member’s card, and nothing else they paid. Their membership ends at once and their card isn’t charged again. It can’t be undone.`,
        oneFirst: (amount: Money) =>
          `This sends ${amount} back to the member’s card, and nothing else they paid. It’s the payment they joined with, so their membership ends at once and their card isn’t charged again. It can’t be undone.`,
      },
      notYours: 'Only the owner and admins can refund orders.',
      platformRefunds:
        'Refunds for this order are made by Levuche. Write to us if the buyer needs one.',
      /**
       * Not on a board (#1553): someone else refunded the order while this
       * sheet was open, so this press sent nothing back.
       */
      raced: (refunded: string, left: string) =>
        `Someone else refunded this order while you had it open: ${refunded} has gone back in all, so nothing more was sent. ${left} is left to refund.`,
      racedAll: (refunded: string) =>
        `Someone else refunded this order while you had it open: ${refunded} has gone back in all, so nothing more was sent. Nothing is left to refund.`,
      /** Not on a board (#1553): the buyer's receipt sent again. */
      resend: 'Send the receipt again',
      resending: 'Sending…',
      resendLead:
        'It goes to the address above and nowhere else, at most three times a day.',
      resentTo: (address: string) => `Receipt sent again to ${address}.`,
      resent_toast: 'Receipt sent again',
      /** The wait in words: `waitWords` in selling/order-receipt.ts. */
      resendSoon: (wait: string) =>
        `It was sent less than a minute ago. Try again in ${wait}.`,
      resendDay: (wait: string) =>
        `It’s been sent three times today, the most for one day. You can send it again in ${wait}.`,
      resendLimited:
        'It was sent a moment ago, or three times today already. Try again later.',
      resendGone:
        'There’s no receipt to send for this order. The buyer’s email may have been removed.',
      resendUnavailable: 'Sending a receipt again isn’t available yet.',
      resendBroken:
        'Receipts can’t be sent again right now. Write to us if it keeps happening.',
      resendNotYours: 'Only the owner and admins can send a receipt again.',
      resendFailed: 'The receipt didn’t send. Try again in a moment.',
      seconds: (n: number) => (n === 1 ? '1 second' : `${n} seconds`),
      minutes: (n: number) =>
        n === 1 ? 'about a minute' : `about ${n} minutes`,
      hours: (n: number) => (n === 1 ? 'about an hour' : `about ${n} hours`),
    },
    /** Not on a board yet (#401): sending an order, in its sheet. */
    shipping: {
      title: 'Shipping',
      method: 'Buyer picked',
      methodFacts: (name: string, amount: string | null) =>
        `${name}, ${amount ?? 'free'}`,
      address: 'Send to',
      noAddress: 'No address came with this order.',
      copyAddress: 'Copy address',
      refused:
        'This address is outside where you ship or sell to, so the buyer gets their money back. Don’t post it.',
      closed: 'Nothing to send for this order.',
      disputed:
        'The buyer’s bank is looking into this payment, so hold it back.',
      held: 'The address differs from the one shipping was priced for. Check it before you send.',
      confirmAddress: 'I’ve checked the address',
      loading: 'Loading its parcels…',
      cantLoad: 'Can’t show its parcels right now.',
      tryAgain: 'Try again',
      parcel: (n: number) => `Parcel ${n}`,
      units: (n: number) => (n === 1 ? '1 item' : `${n} items`),
      status: {
        label_created: 'Not sent yet',
        in_transit: 'On its way',
        out_for_delivery: 'Out for delivery',
        delivered: 'Delivered',
        returned: 'Returned',
        failure: 'Couldn’t be delivered',
        cancelled: 'Cancelled',
      },
      track: 'Track it',
      start: 'Mark shipped',
      startMore: 'Ship the rest',
      lead: 'The buyer gets an email saying it’s on its way, with the tracking when you add it.',
      carrier: 'Carrier',
      otherCarrier: 'Other',
      carrierName: 'Carrier’s name',
      number: 'Tracking number',
      link: 'Tracking page',
      linkHint: 'The buyer sees it as text, so they can check where it goes.',
      linkWrong: 'Use an address that starts with https://',
      count: (left: number) => `How many in this parcel, up to ${left}`,
      countWrong: (left: number) => `Use a number from 1 to ${left}`,
      cancel: 'Not yet',
      sending: 'Saving…',
      moves: {
        in_transit: 'Mark on its way',
        delivered: 'Mark delivered',
        returned: 'Mark returned',
      },
      returnedLead:
        'Mark this parcel as returned? You can’t change it after. It doesn’t refund the buyer: do that below.',
      returnedYes: 'Yes, it came back',
      returnedNo: 'Keep it as it is',
      pickup: 'The buyer collects this order.',
      collected: 'Mark collected',
      shippedToast: 'Marked shipped',
      savedToast: 'Order updated',
      failed: 'Couldn’t save that.',
      /** When the parcel is made but not yet marked as on its way. */
      half: 'The parcel is saved, but it isn’t marked as on its way yet. Choose Mark on its way.',
      notYours: 'Only the owner and admins can ship orders.',
    },
  },

  /** The fee lines, wherever a creator reads them. */
  saleSplit: SALE_SPLIT,

  /** How a price reads, wherever a creator reads one (#357). */
  price: PRICE,

  /** The sale card in a selling section's settings (SaleCardFlow). */
  saleCard: {
    notOnSaleYet: 'Not on sale yet',
    addedByAssistant: 'Not on sale yet · added by your assistant',
    goesOnSale: 'Goes on sale when you publish',
    offSale: 'Off sale',
    product: 'Product',
    priceSetInProducts: 'Price set in your products.',
    openProducts: 'Open products',
    price: 'Price',
    priceLocked: (price: Money) => `${price}, locked to the product`,
    downloadFacts: 'Selling a download: you’re the seller and handle refunds.',
    termsHeading: 'Seller terms: downloads',
    /**
     * A Free download (#365) in place of the three above. Not on a board.
     * A claim isn't a sign-up to the creator's news (#343, decision 6).
     */
    free: {
      facts:
        'Giving away a download: people give their name and email to get it. You’re the one giving it, and a claim isn’t a sign-up to your news.',
      termsHeading: 'Seller terms: free downloads',
      smallPrint: {
        before:
          'By putting this on sale you confirm you may give it away and it follows the',
        link: 'Creator rules',
        after: '. Levuche takes no fee on a free product.',
      },
    },
    /** A Tip jar (#361). Not on a board. */
    tipFacts:
      'Taking tips: fans choose what to pay, you’re the seller and handle refunds.',
    tipTermsHeading: 'Seller terms: tips',
    /** A shipped product (#349). Not on a board. */
    shipped: {
      facts:
        'Selling something you ship: you’re the seller, you send each order yourself, and handle returns and refunds. Goods are often taxed. Your Store, under Tax at checkout, says whether tax is added.',
      termsHeading: 'Seller terms: shipped products',
      stock: (count: number) =>
        count === 1 ? '1 in stock.' : `${count} in stock.`,
      /** "Ships to United States and Canada. Shipping from $5.00 is added." */
      ships: (countries: string, cheapest: Money | null) =>
        cheapest
          ? `Ships to ${countries}. Shipping from ${cheapest} is added when they pay, and it’s all yours less Stripe’s card fee.`
          : `Ships to ${countries}, free.`,
      at: (price: Money) => `When a buyer pays ${price}`,
      changed:
        'Its options or prices changed. Check them and confirm to put it back on sale.',
      confirm: 'Confirm the changes',
      confirmAgain:
        'Changing the product, its options or any price asks you to confirm again.',
    },
    /** A call or session (#369). Not on a board. */
    call: {
      facts:
        'Selling a call: buyers pick a time from your hours, you’re the seller and handle refunds.',
      freeFacts:
        'Giving away a call: people give their name and email and pick a time from your hours.',
      termsHeading: 'Seller terms: bookings',
      /** "30 min each, in Europe/London time". */
      length: (minutes: number, zone: string) =>
        `${lengthWords(minutes)} each. Your hours are in ${zone.replaceAll('_', ' ')} time.`,
      /** A group session: more than one person to a time. */
      seats: (seats: number) => `Up to ${seats} people can book the same time.`,
      /** The buyer's cancel and move rules, in one or two sentences. */
      rules: callRules,
    },
    /** A Service (#348). Not on a board. */
    service: {
      facts:
        'Selling your work: you’re the seller, you deliver it in time and you handle refunds.',
      termsHeading: 'Seller terms: services',
      delivery: (days: number) =>
        days === 1 ? 'Delivered within 1 day' : `Delivered within ${days} days`,
      questions: (count: number) =>
        count === 0
          ? 'No questions for the buyer'
          : count === 1
            ? '1 question for the buyer'
            : `${count} questions for the buyer`,
      deposit: (now: Money, later: Money) =>
        `${now} when they order, ${later} when it’s ready`,
      /** A package's fee lines, under its name. */
      packageSplit: (name: string, price: Money) =>
        name ? `${name}, ${price}` : price,
      changed:
        'Its packages, deposit, delivery time or questions changed. Confirm them to put it back on sale.',
      confirmNew: 'Confirm the changes',
    },
    /** A Membership (#346). Not on a board. */
    membership: {
      facts:
        'Selling a membership: you’re the seller, members pay you until they cancel, you give them what you promise and you handle refunds.',
      termsHeading: 'Seller terms: memberships',
      renews: 'Each one renews until the member cancels.',
      trial: MEMBERSHIP_LINES.trial,
      /** A tier's fee lines, under its name and price. */
      planSplit: (tier: string, price: Money) => `${tier}, ${price}`,
      /** Above the fee lines. */
      eachPayment: 'For each payment:',
      changed:
        'Its tiers, prices, perks or free trial changed. Confirm them to put it back on sale. Members who already pay keep their price.',
      confirmNew: 'Confirm the changes',
      confirmAgain:
        'Changing its tiers, a price, the perks or the trial asks you to confirm again. Members who already pay keep their price.',
    },
    /**
     * "By putting this on sale … follows the [Creator rules], and Levuche’s
     * fee is N%, up to $X a year and then 0%." No yearly limit set (`most`
     * absent): it ends at N%.
     */
    smallPrint: (feePercent: string, most?: Money) => ({
      before:
        'By putting this on sale you confirm you may sell it, it follows the',
      link: 'Creator rules',
      after: most
        ? `, and Levuche’s fee is ${feePercent}%, up to ${most} a year and then 0%.`
        : `, and Levuche’s fee is ${feePercent}%.`,
    }),
    /** Version B, the owner's pick: ticked before Put on sale works. */
    confirmBox: 'I confirm the above',
    putOnSale: 'Put on sale',
    seeWhatBuyersSee: 'See what buyers see',
    /** The fee breakdown, folded once the section is on sale (#1037). */
    howItSplits: 'How the price splits',
    confirmAgain:
      'Changing the product or its price asks you to confirm again.',
    priceChanged: (newPrice: Money) =>
      `Its price changed to ${newPrice}. Confirm the new price to put it back on sale.`,
    confirmNewPrice: 'Confirm new price',
    /** A call's new length (#369). */
    lengthChanged: (newLength: string) =>
      `Its length changed to ${newLength}. Confirm it to put it back on sale.`,
    confirmNewLength: 'Confirm new length',
    onSale: 'On sale',
    /** Pay what you want (#357), above each SaleSplit. Not on a board. */
    atLeast: (least: Money) => `When a buyer pays the least, ${least}`,
    atSuggested: (suggested: Money) =>
      `When a buyer pays the suggested ${suggested}`,
    /** What Put on sale answers when it can't record the press (#189). */
    press: {
      notOffered: 'That section isn’t offered yet.',
      tickTheBox: 'Tick “I confirm the above” to put it on sale.',
      reload: 'This section changed. Reload to see the latest.',
      cantCheck: 'Can’t check your product right now. Try again.',
      changed: 'Something on this card changed. Check it and confirm again.',
      failed: 'Couldn’t put it on sale. Try again.',
    },
    /** Why a selling section has no card to confirm yet. */
    missing: {
      noProduct: 'Pick a product to put this section on sale.',
      /** A draft product an assistant picked (#787). */
      productDraft:
        'This product is still a draft, so it isn’t on sale. Publish it in your Store, under Products, then put it on sale here.',
      productGone:
        'That product isn’t published any more, or has no price. Pick another.',
      cantCheck: 'Can’t check your product right now.',
      noFees: 'Selling isn’t ready on this page yet.',
      noTerms: 'Selling isn’t ready on this page yet.',
      /** A Tip jar whose amounts don't fit its product (#361). */
      tipAmounts:
        'Some amounts in this section are outside the product’s least and most price. Change them under Amounts.',
      /** A shipped product (#349) nothing can send, or with no weight. */
      noShipping:
        'No shipping rate can send this product yet. Add one in your Store, under Shipping, in its currency.',
      noWeight:
        'One of your shipping rates goes by weight, and this product has an option with no weight. Add its weight in your Store, under Products.',
    },
    /**
     * The product picker in a selling section's settings (#188). Not on a
     * board yet; says only what's true today.
     */
    /** The sale card read again after a new pick (#1280). */
    cardLoading: 'Checking this product…',
    picker: {
      choose: 'Pick a product',
      /** A Booking section (#369): a call to sell, or its own link. */
      call: 'Call to sell',
      chooseCall: 'None: use my own booking page',
      callHint:
        'Pick a call and buyers choose a time and pay on your page. Or leave it and link to your own booking page below.',
      noCalls: 'To take bookings and payment on your page,',
      makeCall: 'make a call in Products',
      loading: 'Getting your products…',
      cantCheck: 'Can’t check your products right now.',
      tryAgain: 'Try again',
      ownersPick:
        'The page’s owner or an admin picks the product and puts it on sale.',
      /**
       * The picked product when the list can't offer it (#1039): by name,
       * with why, or these plain words when its name can't be read.
       */
      unlisted: (title: string, draft: boolean) =>
        draft ? `${title} · a draft, not on sale` : `${title} · not on sale`,
      unlistedUnnamed: 'A product that isn’t on sale',
      /** A free item with buyer countries can't be given away (#365). */
      freeCountries:
        'A free product can’t be limited to some countries. Take the country list off it, then pick it here.',
    },
    noProducts: {
      title: 'No products yet',
      body: 'Set up selling for this page, then pick the product to sell here. A draft shows here once you publish it in your Store, under Products.',
      button: 'Start selling',
      assistant:
        'Your assistant can add this section. Picking the product and Put on sale are yours.',
    },
  },

  /** See what buyers see (BuyerPreviewFlow). */
  buyerPreview: {
    title: 'See what buyers see',
    lead: (section: string) =>
      `Your ${section} section, as a buyer meets it. The payment step is Stripe’s own page.`,
    /** Back from the preview to the section in the editor. Not on a board yet. */
    back: 'Back to the section',
    stepLabel: 'Step',
    steps: {
      onPage: 'On your page',
      checkout: 'Checkout summary',
      payment: 'Payment',
      order: 'Order page',
    },
    /** The grey frame that stands for Stripe's page. */
    paymentFrame: {
      title: 'Card payment on Stripe’s page',
      refunds: (refundWindow: string) => `Refunds: ${refundWindow}`,
      note: 'Stripe’s own checkout. We never redraw it.',
    },
    receipt: 'Buyers also get an email receipt that names you as the seller.',
    whatYouGet: {
      title: 'What you get',
      forEachSale: (product: string) => `For each sale of ${product}:`,
      /** A membership (#346) is paid again and again, each plan its price. */
      forEachPayment: (product: string) =>
        `For each payment a member makes for ${product}:`,
      refunds:
        'Refunds are yours. Each order and its buyer’s email are in your Store, under Orders.',
    },
  },

  /**
   * A new Seller terms or fee version (#198): the Home card, its sheet and
   * Agree, once per page. Not on a board yet. The fee-rise sentence is a
   * PROPOSAL for counsel to confirm (#198), as is its 30 days' notice
   * (FEE_RISE_NOTICE_DAYS in src/lib/selling/decisions.ts).
   */
  termsChange: {
    /** The Home card's title before the date. */
    title: (date: string) => `Seller terms change on ${date}`,
    /** The Home card's title once the date has come and it isn't agreed. */
    titleChanged: (date: string) => `Seller terms changed on ${date}`,
    /** PROPOSAL, counsel to confirm (#198): a fee rise's notice. */
    feeRise: (date: string) =>
      `From ${date}, selling on this page means you agree to the new terms.`,
    /** Before the date: nothing stops meanwhile. */
    meanwhile:
      'Your sections stay on sale. Agree once for this page, whenever you’re ready.',
    /** After the date: live sales go on, changes wait. */
    changesWait:
      'Your sections stay on sale. Agree to the new Seller terms to keep selling changes.',
    open: 'See what’s changing',
    /** The sheet's title. */
    sheetTitle: (date: string) => `What’s changing on ${date}`,
    /** The sheet's short list, one line per change (TERMS_CHANGES). */
    changes: {
      'fee-rise': 'Levuche’s fee on each sale goes up.',
      'fee-cut': 'Levuche’s fee on each sale goes down.',
      'seller-terms': 'The Seller terms change.',
      'creator-rules': 'The Creator rules change.',
    },
    sections: 'Your sections on sale',
    /** A live section's net before and after, from feeSplit. */
    net: (now: Money, date: string, after: Money) =>
      `You get about ${now}, from ${date} ${after}`,
    /** When the fee doesn't change for it. */
    netSame: (now: Money) => `You get about ${now}, the same after`,
    /** When the new fee can't be shown yet. */
    netLater: (now: Money) =>
      `You get about ${now} now. The new amount shows here once the new fee is set.`,
    /** When nothing can be worked out (the fee can't be read). */
    cantShow: 'Your amounts can’t be shown right now. Try again later.',
    readTerms: 'Read the new Seller terms',
    once: 'You agree once for this page, not for each section.',
    agree: 'Agree',
    /** A teammate who can't pay for the page. */
    /** After Agree. */
    agreed: (version: string) =>
      `Thanks. You agreed to Seller terms version ${version} for this page.`,
    /** The version or the fee changed after the sheet was opened. */
    changedSince:
      'The Seller terms or the fee changed while you were reading, so nothing was agreed. Look again, then agree.',
    /** Agree couldn't be recorded. */
    failed: 'That didn’t go through. Try again.',
  },

  /** Publish on a page that sells (SellingPublishFlow). */
  publish: {
    needsAFix: NEEDS_A_FIX,
    cantCheck: {
      line: 'Can’t check selling right now, try again',
      nothingPublished: 'Nothing was published. Your draft is saved.',
      button: 'Try again',
    },
    /**
     * page-not-paid's fix button when the page's price can't be shown (the
     * editor's sheet doesn't load it); the publish screen says "Buy for".
     */
    buyPage: 'Buy your page',
    /** After a publish the server refused for a selling line. */
    refused:
      'Nothing was published. Fix what’s listed under Needs a fix, then publish.',
    /** After a publish whose selling changed since the sheet was opened. */
    changed:
      'Selling on this page changed after you opened Publish, so nothing was published. Look it over again, then publish.',
    /**
     * What an AI agent is told when it tries to publish a page that sells
     * or has sections still to buy: a person publishes those.
     */
    agentRefused:
      'This page sells, or has sections still to buy, so only the creator can publish it, from the Publish screen in Levuche.',
    /** An AI agent's next step (publish_site) while selling lines stand. */
    agentFixFirst:
      'Selling needs a fix before this page can go live, and only the creator can make it, in Levuche. Give them publish_url.',
    /**
     * Needs a fix, grouped (#1037): the page-wide lines under one heading,
     * then each section's lines under the section's name.
     */
    groups: { page: 'Your page and payments' },
    /**
     * The editor's one selling banner (#1037): how many lines stand
     * between this page and selling, and a way to see them.
     */
    banner: {
      line: (count: number) =>
        count === 1
          ? '1 thing to fix before this sells'
          : `${count} things to fix before this sells`,
      open: 'See what to fix',
    },
    /** A warning, never a block: Publish stays on. */
    payoutsPaused: {
      line: 'Stripe has paused payouts for this page. Buyers can still pay; see your Store, under Payouts.',
      button: 'Open your Store',
    },
    summary: {
      title: 'Selling on this page',
      price: 'Price',
      youGet: SALE_SPLIT.youGet,
      seeWhatBuyersSee: 'See what buyers see',
      termsAgreed: (version: string, date: string) =>
        `Seller terms version ${version}, agreed ${date}.`,
      button: (count: number) =>
        count === 1
          ? 'Publish and put 1 thing on sale'
          : `Publish and put ${count} things on sale`,
    },
  },
  /**
   * The Sales tab (#438): what sold and to whom, for the owner and admins
   * (`seeSales`). Not on a board yet.
   */
  sales: {
    /**
     * The menu item (#1065): the Selling area, where Sales was. People read
     * Store (owner, 26 Dec 2026); the code and its addresses keep `selling`.
     */
    tab: 'Store',
    none: 'No sales yet. They show here as soon as a buyer pays.',
    unreadable: 'We can’t read your sales right now. Try again in a moment.',
    columns: {
      when: 'When',
      product: 'Product',
      buyer: 'Buyer',
      paid: 'Paid',
      status: 'Status',
    },
    more: (count: number) => `and ${count} more`,
    noName: 'No name given',
    standing: {
      paid: 'Paid',
      /** A membership (#346), in place of Paid. */
      joined: 'Joined',
      'part-paid': 'Deposit paid',
      'partly-refunded': 'Partly refunded',
      refunded: 'Refunded',
      disputed: 'Disputed with their bank',
    },
    refundedPart: (amount: string) => `${amount} refunded`,
    newer: 'Newer sales',
    older: 'Older sales',
  },
  /**
   * Home's selling notices (#351), from Buildbase's events, for the owner
   * and admins (`seeSales`). Not on a board yet. A dispute's notice goes
   * once it closes; a failed payout's once a later one reaches the bank.
   */
  homeNotices: {
    dispute: {
      title: 'A buyer disputed an order',
      body: (count: number) =>
        count === 1
          ? 'A buyer asked their bank to take back what they paid for an order. Stripe asks you for proof of the sale: answer it there before the date Stripe gives, or the money goes back to the buyer.'
          : `Buyers asked their bank to take back what they paid for ${count} orders. Stripe asks you for proof of each sale: answer it there before the date Stripe gives, or the money goes back to the buyer.`,
      link: 'See your orders',
    },
    payoutFailed: {
      title: 'Stripe couldn’t pay you out',
      body: 'Your bank turned down a payout, so the money is back in your Stripe balance. Check the bank account your sales are paid to; once it’s right, the money goes out again.',
      link: 'See your payouts',
    },
  },
} as const;

/** Words a buyer reads: the section on the page, /buy and the order page. */
export const BUYER_SELLING_WORDS = {
  /** The section on the creator's page, by its state (BuyerJourneyFlow). */
  sellState: {
    idle: 'Buy',
    sold_out: 'Sold out',
    unavailable: 'Not on sale right now',
    not_taking_orders: 'Not taking orders right now',
  } satisfies Record<SellStateCode, string>,

  /** /buy, when it can't sell; every state has a way back. */
  buyState: {
    'sold-out': {
      title: 'Sold out',
      body: (creator: string) => `${creator} hasn’t added more yet.`,
    },
    'not-on-sale': { title: 'Not on sale right now' },
    'not-taking-orders': { title: 'Not taking orders right now' },
    busy: {
      title: 'Lots of people are buying right now.',
      body: () => 'Try again in a minute.',
      button: 'Try again',
    },
    /** Not on a board. Never "you": the others may be on the same Wi-Fi. */
    'payments-open': {
      title: 'Too many payments are open.',
      body: () => 'Finish the one you’ve started, or try again in 30 minutes.',
      button: 'Try again',
    },
    /** A call with nothing free (#370). Not on a board. */
    'no-times': { title: 'No free times right now. Check back soon.' },
  } satisfies Record<
    BuyStateCode,
    { title: string; body?: (creator: string) => string; button?: string }
  >,
  /** /buy, when the item can't go to this buyer (said in place of not on sale). */
  buyNote: {
    'not-sold-here': 'Not sold where you are.',
    'own-product': 'You can’t buy your own product.',
    /** Joining twice with one email (#382). */
    'already-member':
      'You’re already a member here with this email. To see or change your membership, open Your purchases at the bottom of the page.',
    /** A second claim by the same email (#365), or one too soon after. */
    'claimed-already':
      'You’ve already claimed this. Check your email for the link, or try again in a few minutes.',
  },

  /**
   * A Free download's claim page (#365). ui's BuySummary words the rest
   * ("Free", "Get it free", the email hint) and the check-your-email page.
   * Not on a board.
   */
  claim: {
    hosted: (creator: string) =>
      `${creator} gives this away through Levuche, which hosts the page.`,
  },
  /**
   * A call or session (#370). Not on a board. ui's BuyTimes and BuySummary
   * word the rest: Pick a time, Change time, the zones and the length.
   */
  call: {
    /** The time a buyer picked, or pressed for, was taken meanwhile. */
    taken: 'That time isn’t free any more. Pick another.',
    /** A group session's price is for each place. */
    each: (price: string) => `${price} each`,
    places: 'Places',
    rules: (
      call: Pick<CallTimes, 'cancel' | 'move'>,
      seller: string,
      free: boolean
    ) => {
      if (!call.cancel && !call.move)
        return `Need to cancel or move it? Ask ${seller}.`;
      const cancel = call.cancel
        ? `You can cancel until ${spanWords(call.cancel.minutesBefore)} before${
            free
              ? ''
              : call.cancel.refund === 'full'
                ? ' for a full refund'
                : ', with no refund'
          }.`
        : `To cancel, ask ${seller}.`;
      const move = call.move
        ? `You can move it until ${spanWords(call.move.minutesBefore)} before.`
        : `To move it, ask ${seller}.`;
      return `${cancel} ${move}`;
    },
  },
  backToPage: 'Back to the page',

  /** How a price reads on /buy (#357). */
  price: PRICE,

  /** A membership (#346), on its section and /buy. Not on a board. */
  membership: {
    ...MEMBERSHIP_LINES,
    /** /buy for a membership (#382). Not on a board. */
    buy: {
      plans: 'Pick how you join',
      plan: (tier: string, period: 'month' | 'year') =>
        `${tier}, ${period === 'month' ? 'by the month' : 'by the year'}`,
      trial: (days: number) =>
        `You pay nothing today. Your card is charged after ${days === 1 ? 'a free day' : `${days} free days`}, and then every month or year, as you pick.`,
      noTrial: 'You’ve had your free trial here.',
      changed:
        'The price or the free trial changed since you opened this page, so please read it again.',
      paysToday: 'You pay today, and then every month or year, as you pick.',
      stop: 'Cancel any time under Your purchases on this page, and you keep it until the time you paid for ends.',
      /**
       * The box to tick before joining. Changing it raises
       * RENEWS_WORDING_VERSION (selling/membership-buy.ts).
       */
      agree: (
        creator: string,
        price: Money | null,
        trialDays: number | string
      ) =>
        `I agree to pay ${creator} ${price ?? 'the price I pick, every month or every year'}, plus any tax${
          trialDays
            ? `, after ${trialDays === 1 ? 'a free day' : `${trialDays} free days`}`
            : ''
        }, until I cancel. My card is charged each time.`,
      /** In place of "used only for this order". */
      card: (creator: string) =>
        `You pay ${creator} through Stripe, which keeps your card details for the payments you agree to. ${creator} and Levuche never see your full card number.`,
    },
    /** The order page of a membership. */
    order: {
      title: 'Your membership',
      free: (day: string, price: Money) =>
        `It’s free until ${day}. Then it’s ${price}, plus any tax, until you cancel.`,
      next: (day: string, price: Money) =>
        `Your next payment is on ${day}: ${price}, plus any tax.`,
      ends: (day: string) => `It ends on ${day} and won’t renew.`,
      over: 'It has ended.',
      open: 'Open the members area',
      manage: 'See, change or cancel your membership',
    },
  },

  /** A service (#348), on its section and /buy. Not on a board. */
  service: {
    deposit: {
      amount: (now: Money) => `${now} now, the rest when it’s ready`,
      share: (percent: string) => `${percent}% now, the rest when it’s ready`,
    },
    /** /buy (#395): the packages, when it's delivered and what's paid. */
    buy: {
      packages: 'Pick a package',
      delivery: (days: number) =>
        days === 1
          ? 'Delivered within 1 day of your order.'
          : `Delivered within ${days} days of your order.`,
      deposit: (now: Money, later: Money) =>
        `Pay ${now} now and ${later} when it’s ready.`,
      /** ui's own deposit line, with its {now} and {later}. */
      depositLine: 'Pay {now} now and {later} when it’s ready.',
      left: (count: number) =>
        count === 1 ? 'Only 1 spot left.' : `Only ${count} spots left.`,
      /** Under the email box's hint. */
      declined: (creator: string) =>
        `${creator} may turn your request down. If so, you get a full refund.`,
      /**
       * The box to tick before a card is kept for the rest of a deposit
       * (#348). Not on a board. Changing it raises CARD_WORDING_VERSION
       * (selling/service-buy.ts).
       */
      card: (
        creator: string,
        { later, sometimes }: { later: Money | null; sometimes: boolean }
      ) =>
        `${sometimes ? 'If my package takes a deposit, I agree' : 'I agree'} that my card is kept and charged ${
          later ? `the last ${later}` : 'the rest of the price'
        }, once, when ${creator} says my order is ready.`,
      /**
       * In the same box, for a buyer in the UK, who has 14 days to cancel.
       * Not on a board. Changing it raises START_WORDING_VERSION
       * (selling/service-buy.ts).
       */
      start: (creator: string) =>
        `I ask ${creator} to start my order now. I can still cancel within 14 days of ordering, and then I pay only for the work already done. Once all the work is done, I can’t cancel.`,
      /** Where the answers go, by whether the service asks any. */
      answers: (creator: string, days: number) =>
        `Levuche keeps your answers for ${creator} and deletes them ${days} days after your order is delivered or refunded. Don’t include passwords, card or bank details, ID numbers or health details.`,
    },
    /**
     * The order page (#395). {seller} is filled in by ui. A request has no
     * email when it's started, so none is promised.
     */
    order: {
      requested: (day: string) =>
        `{seller} has your request. It’s due by ${day}, and you’ll get an email when it’s ready.`,
      inProgress: (day: string) =>
        `It’s due by ${day}. You’ll get an email when it’s ready.`,
      late: (day: string) =>
        `It was due by ${day}. Write to {seller} to ask when it’ll be ready, or for a refund.`,
      /** What was paid of a price in parts. */
      paidOf: (paid: Money, total: Money) => `${paid} of ${total} paid`,
      /** The rest, before {seller} asks for it. */
      left: (left: Money, creator: string) =>
        `${left} is left to pay. ${creator} charges it to the card you used when your order is ready.`,
      /** Buildbase sends the receipt once every part is paid. */
      receiptLater: (order: string, email: string) =>
        `Order ${order}. Your receipt goes to ${email} once all of it is paid.`,
      /** Above Pay the rest, when that card was refused. */
      refused: (left: Money) =>
        `Your card was refused for the last ${left}. Pay it here with any card.`,
      yourLink: 'Finished work',
      declined: {
        title: (creator: string) => `${creator} couldn’t take this request`,
        body: 'You’ve been refunded in full.',
      },
    },
    /**
     * Emails to the buyer (#395), from Levuche for the creator. Plain text.
     * The receipt is Buildbase's; it sends nothing for a refund, a refused
     * card or work marked done.
     */
    email: {
      /** A deposit only: its receipt comes once all of it is paid. */
      requested: {
        subject: (creator: string) => `${creator} has your request`,
        body: (title: string, creator: string, day: string) =>
          `${creator} has your request: ${title}. It’s due by ${day}. We’ll email you when it’s ready. The rest of the price is then charged to the card you used, once, as you agreed.`,
        open: 'Follow it on your order page:',
      },
      declined: {
        subject: (creator: string) => `${creator} couldn’t take your request`,
        body: (title: string, creator: string) =>
          `${creator} couldn’t take this request: ${title}. You’ve been refunded in full.`,
        open: 'Your order page:',
      },
      ready: {
        subject: (creator: string) => `Your order from ${creator} is ready`,
        body: (title: string, creator: string) =>
          `${creator} finished your order: ${title}.`,
        open: 'See it on your order page:',
      },
      /** Above the creator's own note, in any of these. */
      note: (creator: string) => `A note from ${creator}:`,
      rest: {
        subject: (creator: string) =>
          `Pay the rest of your order from ${creator}`,
        body: (left: Money, title: string) =>
          `Your card was refused for the last ${left} of your order: ${title}. Nothing was charged.`,
        open: 'Pay it on your order page, with any card:',
      },
      /** When the page's own link can't be given any more. */
      earlier: 'Open the order page from your receipt or an earlier email.',
      questions: (creator: string) =>
        `This link is only for you. For questions, write to ${creator}. Their contact is on that page.`,
    },
  },

  /** /buy: the checkout summary. */
  checkout: {
    download: 'Download it straight after paying.',
    price: 'Price',
    /** Pay what you want (#357). Not on a board. */
    yourPrice: 'Your price',
    priceRange: (least: Money, most: Money | null) =>
      most ? `From ${least} to ${most}.` : `${least} or more.`,
    notAnAmount: 'Enter an amount in numbers.',
    tooLow: (least: Money) => `Enter at least ${least}.`,
    tooHigh: (most: Money) => `Enter no more than ${most}.`,
    soldBy: (creator: string) => `Sold by ${creator}`,
    /** "By buying, you agree to [creator]’s [Terms] and [Refund policy]." */
    agree: (creator: string) => ({
      before: `By buying, you agree to ${creator}’s`,
      terms: 'Terms',
      and: 'and',
      refund: 'Refund policy',
      after: '.',
    }),
    refunds: (refundText: string) => `Refunds: ${refundText}`,
    privacy: (creator: string) => ({
      before: `How ${creator} uses your name and email:`,
      link: 'Privacy policy',
    }),
    name: 'Your name',
    email: 'Email',
    emailHint: 'Your receipt and download link go here.',
    /**
     * A tip (#361). Not on a board. The amount box's label keeps ui's
     * {currency} placeholder, which ui fills in.
     */
    tipAmount: 'Your tip ({currency})',
    /**
     * A tip's legal line above its button (#1280), in place of ui's "By
     * buying, …". Keeps ui's {seller}, {terms} and {refund} placeholders.
     */
    tipTerms: 'By tipping, you agree to {seller}’s {terms} and {refund}.',
    /**
     * The fan's optional private message with a tip (#361). ui adds
     * "(optional)" to the label and "Up to N characters." under it.
     */
    message: {
      legend: (creator: string) => `A message for ${creator}`,
      label: 'Message',
      help: (creator: string) =>
        `Only ${creator} sees it, never anyone visiting the page.`,
      tooLong: (max: string) => `Keep your message to ${max} characters.`,
    },
    button: 'Continue to payment',
    /**
     * Something shipped (#349, #400): what ui's BuySummary doesn't word
     * itself. Not on a board.
     */
    ship: {
      option: 'Option',
      priced: (label: string, price: Money) => `${label}, ${price}`,
      several: (total: Money, quantity: number, each: Money) =>
        `${total} (${quantity} × ${each})`,
      from: PRICE.from,
      note: {
        combination: 'That combination isn’t sold. Pick another.',
        'sold-out': 'That one is sold out. Pick another.',
        'new-price':
          'The price for what you picked is shown here. Check it, then continue.',
      },
      shippingFrom: (amount: Money) => `Shipping from ${amount}.`,
      shippingFree: 'Shipping is free.',
      way: (name: string, amount: Money, days: string | null) =>
        days ? `${name} ${amount}, ${days}` : `${name} ${amount}`,
      free: 'free',
      days: (least: number, most: number) =>
        most === 1
          ? '1 business day'
          : least === most
            ? `${most} business days`
            : `${least} to ${most} business days`,
      ways: (list: string, several: boolean) =>
        several
          ? `Shipping: ${list}. You pick one when you pay.`
          : `Shipping: ${list}.`,
      policy: 'Shipping and returns policy',
    },
    /** A discount code (#263). Not on a board. */
    code: {
      open: 'Have a discount code?',
      label: 'Discount code',
      apply: 'Apply',
      /** The price at the top once a code counts. */
      price: (pay: Money, code: string) => `${pay} with ${code}`,
      off: (code: string, off: Money, pay: Money, before: Money) =>
        `${code} takes ${off} off. You pay ${pay} instead of ${before}.`,
      offShipped: (code: string, off: Money, pay: Money, before: Money) =>
        `${code} takes ${off} off. You pay ${pay} instead of ${before}, plus shipping.`,
      /** The price moved since the page last said it. */
      changed:
        'The price with your code is shown here. Check it, then continue.',
      /** Nothing is picked yet, so nothing can be worked out. */
      later: 'Pick what you want above, then press Apply to see the new price.',
      cantCheck:
        'We can’t check this code right now. You can still continue: if it works, the new price shows before you pay.',
      refused: {
        unknown: 'That code doesn’t work here. Check it, or go on without it.',
        'not-started': 'That code hasn’t started yet.',
        ended: 'That code has ended.',
        'used-up': 'That code is used up.',
        'used-by-you':
          'You’ve used that code already. If you left a payment unfinished, you can use it again in about 30 minutes.',
        'other-product': 'That code is for something else.',
        'too-much':
          'That code takes too much off this, so it can’t be used here.',
        deposit: 'Codes don’t work on something paid with a deposit.',
      },
    },
    /** The seller's contact, above Levuche's small print. Not on a board yet. */
    contact: (creator: string) => ({
      before: `Questions? Write to ${creator} at`,
      after: '.',
    }),
    address: (creator: string) => `${creator}’s address:`,
    hosted: (creator: string) => ({
      line: `${creator} sells this through Levuche, which hosts the page.`,
      link: 'Buying from a creator',
    }),
    /** What the card is for, and who sees it. Not on a board. */
    card: (creator: string) =>
      `You pay ${creator} through Stripe, which keeps your card details. ${creator} and Levuche never see your full card number. Your card is used only for this order.`,
    /**
     * The unticked box for the seller's emails (#279). Not on a board.
     * Changing it raises NEWS_WORDING_VERSION (selling/buyer-news.ts).
     */
    news: (creator: string) =>
      `Email me news from ${creator}. I can stop it any time.`,
    /**
     * The unticked box for one reminder of an unpaid checkout (#279). Not
     * on a board. Changing it raises REMINDER_WORDING_VERSION
     * (selling/buyer-news.ts).
     */
    remind: (creator: string) =>
      `If I don’t finish paying, email me one reminder about this from ${creator}.`,
    /** Shown only when the waiver is turned on (after the pilot). */
    waiver:
      'I want to download now and understand I lose my 14-day right to cancel.',
  },

  /**
   * The foot of an email a creator writes to their buyers (#279), and the
   * page its stop link opens. Not on a board.
   */
  newsEmail: {
    why: (seller: string) =>
      `You get this because you bought from ${seller} and said yes to their news.`,
    /** The same line for someone who signed up on the page. */
    whySignup: (seller: string) =>
      `You get this because you signed up for ${seller}’s news on their page and confirmed it.`,
    stop: 'Stop these emails',
    write: (seller: string, email: string) =>
      `Reply to this email to write to ${seller}, or use ${email}`,
    /** The sender's name in the inbox. */
    from: (seller: string) => `${seller} via Levuche`,
    sentWith: 'Sent with Levuche.',
    report: 'Report this email',
    page: {
      ask: (seller: string) => `Stop emails from ${seller}?`,
      body: 'You’ll still get receipts and anything about your orders.',
      button: 'Stop these emails',
      done: (seller: string) => `You won’t get news from ${seller} any more.`,
      doneBody:
        'An email already on its way may still arrive. To hear from them again, tick the box the next time you buy, or sign up on their page.',
      test: 'This is a test email’s link, so there’s nothing to stop. In a real email it stops them for that buyer.',
      unknown:
        'This link doesn’t work. Open it again from the email, whole. If it still doesn’t, write to the seller: their address is at the end of the email.',
    },
  },

  /**
   * Confirming a newsletter sign-up (#279): the email, the page its link
   * opens, and what the section says once sent. Not on a board. Changing
   * what's agreed to (`ask`, `body`) raises CONFIRM_WORDING_VERSION
   * (selling/news-signups.ts).
   */
  confirmNews: {
    subject: (seller: string) => `Confirm you want news from ${seller}`,
    intro: (seller: string) =>
      `Do you want news by email from ${seller}? Press the link to say yes:`,
    otherwise:
      'If you didn’t sign up, do nothing: you won’t get any news. The link works for 7 days.',
    why: (seller: string) =>
      `You get this because someone typed this address into the news sign-up box on ${seller}’s page.`,
    /** Under the section, once sent; after the creator's own thanks. */
    sent: 'One more step: check your email and press the link in it to confirm.',
    page: {
      title: 'Confirm your sign-up',
      ask: (seller: string) => `Get news by email from ${seller}?`,
      body: 'Each email has a link to stop them.',
      button: 'Yes, email me news',
      done: (seller: string) => `You’ll get news from ${seller}.`,
      doneBody: 'Each email has a link to stop them, any time.',
      old: 'This link is too old. Sign up again on the page and we’ll send you a new one.',
      unknown:
        'This link doesn’t work. Open it again from the email, whole, or sign up again on the page.',
    },
  },

  /** The one reminder of a checkout left unpaid (#279). Not on a board. */
  reminderEmail: {
    subject: (title: string) => `You didn’t finish buying ${title}`,
    intro: (title: string, seller: string) =>
      `You started buying ${title} from ${seller} and didn’t finish paying. This order wasn’t charged.`,
    finish: 'If you still want it, start again here:',
    once: 'If you’ve changed your mind, do nothing. We won’t remind you again.',
    why: (seller: string) =>
      `You get this because you asked for one reminder when you started buying from ${seller}.`,
    product: 'something',
  },

  /** The order page, themed as the creator. */
  order: {
    number: (order: string) => `Order ${order}`,
    /** The discount code it was paid with (#263). Not on a board. */
    code: (code: string, off: Money) => `${code} took ${off} off.`,
    confirming: {
      title: 'Confirming your payment',
      body: 'This takes a few seconds. The page refreshes by itself.',
    },
    /**
     * Who sold it as they were the day it was paid (#1554): the legal name
     * and address under the order. Not on a board yet.
     */
    soldBy: { title: 'Sold by' },
    paid: {
      title: 'Thanks, it’s yours',
      line: (order: string, email: string) =>
        `Order ${order}. A receipt that names the seller is on its way to ${email}.`,
      file: (kind: string, size: string) => `${kind} · ${size}`,
      download: 'Download',
      questions: 'Questions or a refund?',
      writeTo: (creator: string) => `Write to ${creator}`,
      /** The email itself, under Write to, to copy. Not on a board yet. */
      email: (email: string) => `Email: ${email}`,
      address: (creator: string) => `${creator}’s address:`,
      /** The subject of the buyer's email to the seller. */
      subject: (order: string) => `Order ${order}`,
      waiverGiven:
        'You asked to download now, so the 14-day right to cancel no longer applies.',
    },
    /**
     * A paid tip (#361). Not on a board. The amount is the order's own, and
     * the receipt line is paid.line's; the creator's thank-you message (the
     * tip's message holding) is headed fromCreator when it has no title.
     */
    tip: {
      title: 'Thanks for your support',
      fromCreator: (creator: string) => `From ${creator}`,
    },
    /** Something shipped (#349, #400). Not on a board. */
    shipped: {
      title: 'Thanks for your order',
      method: (name: string, amount: Money | null) =>
        `${name}, ${amount ?? 'free'}`,
      disputed: 'Your bank is looking into it.',
      /** The address was outside where the seller ships or sells to. */
      outside: {
        title: 'This order can’t be sent there',
        body: (creator: string, amount: Money) =>
          `${creator} doesn’t ship to that address, so nothing is sent. ${amount} went back to how you paid.`,
      },
    },
    /** Not on a board yet (#191, 5 Dec): said plainly, in place of thanks. */
    refunded: {
      title: 'This order was refunded',
      body: (amount: string) => `${amount} went back to how you paid.`,
    },
    /** Paid from a country it isn't sold in, and all given back. */
    notSoldThere: {
      title: 'This isn’t sold in your country',
      body: (creator: string, amount: string) =>
        `${creator} doesn’t sell this where your card or address is from, so the order didn’t go through. ${amount} went back to how you paid.`,
    },
    partlyRefunded: {
      title: 'Part of this order was refunded',
      body: (amount: string) => `${amount} went back to how you paid.`,
    },
    disputed: {
      title: 'This payment is disputed',
      body: 'Your bank is looking into it. Your download stays here until it’s settled.',
    },
    notCompleted: {
      title: 'This order wasn’t paid',
      body: 'Nothing was charged. You can buy it again from the page.',
    },
    notFound: {
      title: 'We can’t find that order',
      body: 'Open the link in your receipt again, or ask the seller.',
    },
    /** A booked call (#371). Not on a board; ui words the rest. */
    call: {
      title: 'You’re booked',
      freeLine: (order: string, email: string) =>
        `Order ${order}. The details are on their way to ${email}.`,
      places: (places: number) => `${places} places`,
      cancelled: {
        title: 'This booking is cancelled',
        body: (seller: string) => `Questions? Ask ${seller}.`,
      },
      /** What the buyer may still do, by the creator's rules. */
      rule: (
        can: { cancel: boolean; move: boolean; refund: 'full' | 'none' | null },
        seller: string
      ) =>
        can.cancel
          ? can.refund === 'full'
            ? 'You can still cancel for a full refund.'
            : can.refund === 'none'
              ? 'You can still cancel, with no refund.'
              : 'You can still cancel.'
          : can.move
            ? `You can still move it. To cancel, ask ${seller}.`
            : `Can’t make it? Ask ${seller}.`,
      refund: {
        full: (amount: Money) => `You get ${amount} back to how you paid.`,
        none: 'You don’t get money back if you cancel now.',
      },
      /** Over the times on /order/move, under ui's "Pick a new time". */
      freeTimes: 'Free times',
      /** Above the new times, when the one picked can't be had. */
      tooSoon: 'That time is too soon to move to. Pick a later one.',
      note: {
        'cancel-closed': (seller: string) =>
          `This booking can’t be cancelled here any more. Ask ${seller}.`,
        'move-closed': (seller: string) =>
          `This booking can’t be moved here any more. Ask ${seller}.`,
        'move-limit': (seller: string) =>
          `You’ve moved this booking as often as you can. Ask ${seller}.`,
        started: () => 'This booking has already started.',
        'not-active': () => 'This booking isn’t active any more.',
        changed: () => 'This booking changed a moment ago. Look again below.',
        'refund-failed': (seller: string) =>
          `Your booking is cancelled, but your money didn’t go back by itself. Ask ${seller} for your refund.`,
      },
    },
    /** Not on a board yet (#357): under the order, once it's paid. */
    invoice: 'Download the invoice',
    /** In its place a while after paying, when it goes by email instead. */
    invoiceEmail: 'Email me the invoice',
    invoiceSentTo: (email: string) => `We sent the invoice to ${email}.`,
    /** Not on a board yet (#357): above the order, when a download isn't given. */
    file: {
      'used-up':
        'You’ve used every download of that file. Ask the seller if you need it again.',
      gone: 'That file isn’t part of this order any more. Ask the seller if you need it.',
      'no-invoice':
        'The invoice isn’t available right now. Ask the seller if you need it.',
      'invoice-sent': 'We sent the invoice to the email on this order.',
      'invoice-limit':
        'We’ve sent the invoice already. Look for the newest email, or try again tomorrow.',
      'no-payment':
        'There’s nothing to pay on this order right now. Nothing was charged.',
    },
  },
} as const;

/**
 * The selling part of /staff, for Levuche's own team. Not creator or buyer
 * text, so it may name the provider (the banned-words test skips it).
 */
export const STAFF_SELLING_WORDS = {
  done: {
    'seller-not-paused':
      'The site is paused, but Buildbase didn’t pause its seller. Press Pause again to retry.',
    'unpaused-seller-paused':
      'The site is back, but its seller is still paused in Buildbase, so it can’t take orders. In Buildbase, open Sellers, find this page’s seller and press Resume.',
    'unpaused-seller-unknown':
      'The site is back, but Buildbase didn’t say if its seller is still paused. In Buildbase, open Sellers and press Resume if it is.',
    'selling-on':
      'Selling is on: every page that finished Start selling takes orders again.',
    'selling-off': 'Selling is off: no page takes orders until it’s turned on.',
    allowed: 'Selling is back on for that page.',
    disallowed: 'Selling is off for that page.',
    'no-page': 'No page has that address.',
    'paused-ended':
      'The site is paused, and its memberships are ended. Its creator sees why it’s paused.',
    'paused-ending':
      'The site is paused. Some of its memberships aren’t ended yet: the daily job goes on with them.',
    'members-ended': 'The memberships are ended.',
    'members-ending':
      'Some memberships aren’t ended yet: the daily job goes on with them.',
  },
  /** Ending a taken down page's memberships (#386). */
  members: {
    withPause: 'End its memberships now too',
    about:
      'Every member loses it at once and isn’t charged again. They get an email. Nothing is refunded by this, and unpausing doesn’t bring them back.',
    title: 'Memberships',
    left: 'Members can still open what they pay for, and go on paying for up to 7 days after a pause. For abuse, end them now.',
    sure: 'I know this can’t be undone',
    end: 'End its memberships now',
    ending: 'Ending…',
    ended: (when: string) => `Ended by the team, ${when}.`,
  },
  // words-ok: Selling. Only the Levuche team reads it: the switch for all sales.
  heading: 'Selling',
  notBuilt:
    'Selling isn’t on in this deploy (SELLING), so no page sells whatever these say.',
  killSwitch: {
    on: 'Pages that finished Start selling take orders.',
    off: 'No page takes orders.',
    about:
      'This is the kill switch: it stops every page at once, with no deploy.',
    turnOff: 'Turn selling off',
    turnOn: 'Turn selling on',
  },
  off: {
    title: 'Pages with selling turned off',
    empty: 'None: every page can sell.',
    row: (address: string, status: string, seller: boolean) =>
      `${address}, ${status}${seller ? ', had started selling' : ''}`,
    turnOn: (handle: string) => `Turn selling back on for ${handle}`,
    addLabel: 'Page address to turn selling off for',
    add: 'Turn selling off for this page',
  },
  log: {
    selling: (on: boolean) => `Selling turned ${on ? 'on' : 'off'}`,
    courses: (on: boolean) => `Selling courses turned ${on ? 'on' : 'off'}`,
    page: (handle: string | null, on: boolean) =>
      `Selling turned ${on ? 'on' : 'off'} for ${handle ?? 'a removed page'}`,
  },
} as const;

/**
 * What a fan reads who joins a page owner's own affiliate program
 * (app#1023), and on their list of pages they share.
 */
export const FAN_AFFILIATE_WORDS = {
  title: 'Share a page and earn',
  closed:
    'This link isn’t open right now. Ask the person who sent it for a new one.',
  /** Agreed to once for each program, before the Join button shows. */
  terms: {
    title: 'First, agree to the terms',
    lead: 'They say what you earn, when you’re paid and how you may share this page.',
    summary: 'Read the terms',
    version: (version: string) => `Version ${version}`,
    box: 'I’m 18 or older and I agree to the terms for sharing a creator’s page.',
    outcome: {
      'not-ticked': 'Tick the box to agree.',
      changed:
        'The terms changed while you were reading. Please read them again.',
      failed: 'That didn’t save. Please try again.',
    },
  },
  /** On its page to join, in the creator's look (app#1018). */
  join: {
    signIn: 'Join with your email',
    signingIn: 'Opening…',
    how: 'You sign in by email, with no password. It’s free.',
    as: (email: string) => `You’re signed in as ${email}.`,
    other: 'Use another email',
    guest: 'Add your email to your Levuche page first, then come back to join.',
    invited: 'The page’s owner invited you to share this page and earn.',
    button: 'Join the program',
    agree: 'Agree and join',
    busy: 'Joining…',
    code: 'Choose your own code (optional)',
    codeHint:
      '3 to 32 letters, numbers, - or _. It goes at the end of your link.',
    refused: {
      own: 'You help run this page, so you can’t join its program.',
      code: 'A code is 3 to 32 letters, numbers, - or _.',
      taken: 'Someone else has that code. Try another one.',
      closed: 'This program just closed, so you can’t join it.',
      failed: 'That didn’t work. Please try again.',
    },
  },
  joined: {
    title: (name: string) => `You share ${name}`,
    asked: (name: string) => `You asked to share ${name}`,
    /** With no live page to name. */
    yours: 'Your affiliate program',
    pending:
      'You asked to join. The page’s owner says yes to each person, so come back here to see their answer and get your link.',
    paused: 'The page’s owner paused you, so new sales don’t earn right now.',
    banned: 'You’re no longer in this program, so new sales don’t earn.',
    /** In a program that nobody new can join: paused, deleted or closed. */
    closed:
      'This program isn’t open right now, so new sales may not earn. What you earned so far is still paid.',
    /** The page itself can't be opened, so there's no link to share. */
    offline:
      'This page isn’t live right now, so your link doesn’t open. What you earned so far is still paid.',
    link: 'Your link',
    linkHint:
      'When someone opens it and buys in the same visit, you earn. Come back to this page any time to see it.',
    copy: 'Copy your link',
    copied: 'Copied.',
    byHand: 'Select the link to copy it.',
    earned: 'What you’ve earned',
    none: 'Nothing yet. Your first sale shows here.',
    held: 'Held',
    ready: 'Ready to pay',
    paid: 'Paid',
  },
  /** How a fan is paid, on the page where they joined. */
  payout: {
    title: 'How you’re paid',
    cameBack: 'Your last payout came back',
    confirm: 'Check your email',
    confirmSent: (email: string) =>
      `We sent a link to ${email}. We use your new PayPal email once you open it.`,
    heldUntil: (date: string) =>
      `You changed how you’re paid, so your next payout waits until ${date}. It keeps your money safe.`,
    paypal: {
      lead: 'We pay you through PayPal. Your share waits here until you add your PayPal email.',
      email: 'PayPal email',
      again: 'PayPal email again',
      emailProblem: 'Type the email you use for PayPal.',
      againProblem: 'The two emails don’t match.',
      save: 'Save',
      saved: 'Saved.',
      goesTo: (email: string) => `Your share goes to ${email} on PayPal.`,
      waiting: (email: string) => `Your share will go to ${email} on PayPal.`,
      change: 'Change',
    },
  },
  /** The rule on saying so, on its own. */
  say: 'When you share a page you earn from, say so next to your link.',
  tell: 'When you share a page you earn from, say so next to your link. You don’t earn on what you buy yourself.',
  pages: {
    title: 'Pages you share',
    held: {
      waiting: 'Waiting for the page’s owner to say yes.',
      paused: 'The page’s owner paused you.',
      offline: 'The page isn’t live right now.',
    },
  },
} as const;

/**
 * A buyer's own account on a creator's page (#381). @levuche/ui writes the
 * sign-in steps and the purchases page's heading and sign-out in the page's
 * language; these are the parts it has no words for. Not on a board yet.
 */
export const BUYER_ACCOUNT_WORDS = {
  /** The link in the page's footer, and on an order. */
  link: 'Your purchases',
  /** The browser tab while signing in. */
  signIn: 'Sign in',
  all: 'See everything you bought here',
  /** On an order page whose link opens nothing. */
  find: 'Sign in to see your purchases',
  kind: {
    download: 'Download',
    call: 'Call',
    service: 'Custom work',
    membership: 'Membership',
    shipped: 'Sent to you',
    tip: 'Tip',
    other: 'Order',
  },
  open: {
    download: 'Get your files',
    call: 'See the booking',
    service: 'See how it’s going',
    membership: 'See your membership',
    shipped: 'Track it',
    tip: 'See your order',
    other: 'See your order',
  },
  /** Beside a purchase, when there's more to say than that it's paid. */
  standing: {
    'part-paid': 'Deposit paid',
    'partly-refunded': 'Partly refunded',
    refunded: 'Refunded',
    disputed: 'Disputed with your bank',
  },
  newer: 'Newer purchases',
  older: 'Older purchases',
  busy: 'We can’t show your purchases right now. Please try again in a minute.',
  /** Under the email box, on a page with an affiliate program. */
  sharing: 'If you share this page to earn, use the email you joined with.',
  share: {
    title: 'Pages you share',
    hint: 'When someone opens your link and buys in the same visit, you earn.',
    copy: 'Press and hold the link, or select it, to copy it.',
    paid: 'Set how you’re paid',
    busy: 'We can’t show what you’ve earned right now. Please try again in a minute.',
  },
  /** The email with the link. Plain text, from Levuche for the creator. */
  email: {
    subject: (creator: string) => `Your link to ${creator}`,
    body: (creator: string, link: string, minutes: number) =>
      [
        `Open this link to sign in to your account with ${creator}:`,
        link,
        `It works once, for ${minutes} minutes.`,
        'If you didn’t ask for it, you can ignore this email. Nobody can sign in without the link.',
        `Sent by Levuche for ${creator}.`,
      ].join('\n\n'),
  },
} as const;

/**
 * The members area (#383) and a member's own membership (#384), beside the
 * words ui's MembersArea and SubscriptionManage bring. Not on a board.
 */
export const MEMBER_WORDS = {
  /** The browser tab, and the link to it from Your purchases. */
  area: 'Members area',
  open: 'Open the members area',
  membership: 'Your membership',
  closed: {
    title: 'This is for members',
    lead: (seller: string) =>
      `Join ${seller}’s membership to see what’s in here.`,
    /** Signed in, with no membership that opens it now. */
    signedIn: (email: string) =>
      `You’re signed in as ${email}, which has no membership here right now.`,
    join: 'See the membership',
    signIn: 'I’m a member: sign in',
    account: 'Your purchases',
  },
  busy: 'We can’t check your membership right now. Please try again in a minute.',
  /** In an open members area with no section for this member yet. */
  empty: 'There’s nothing in here yet. Come back soon.',
  /** What's beside a tier's name on the membership's page. */
  tier: (tier: string, price: Money) => `${tier}, ${price}`,
  stopped:
    'You can’t open the members area right now. If you got a refund, it stays closed.',
  /** A move that waits for the end of the period. */
  moves: {
    line: (tier: string) => `You move to ${tier} on`,
    stay: 'Keep the tier I have',
  },
  /** By the month, on a membership that also sells years. */
  yearly:
    'To pay by the year instead, cancel this one. When it ends, join again and pick a year.',
  monthly:
    'To pay by the month instead, cancel this one. When it ends, join again and pick a month.',
  nothingToday: 'Nothing today',
  /** A move that waits; ui adds " on" and the day after it. */
  firstOn: (price: Money) => `${price}, first charged`,
  /** The price went up between the two presses. */
  changed: 'What you pay today changed, so please check it again.',
  /** Said once, after a press. */
  done: {
    cancelled: 'Your membership won’t renew. You keep it until it ends.',
    over: 'Your membership has ended, and your card won’t be charged for it again.',
    kept: 'Your membership renews again as before.',
    moved: 'You’re on your new tier.',
    moves: 'Your new tier starts when this period ends.',
    stays: 'You keep the tier you have.',
    failed: 'That didn’t go through, so nothing changed.',
    unsure:
      'We didn’t get an answer in time. Check below how your membership stands before you try again.',
  },
} as const;

/**
 * Emails to a member about what they pay (#385), sent for the creator.
 * Buildbase sends the receipt of the first payment and everything about a
 * payment that failed; these are the rest. Plain text. Not on a board. The
 * days before a charge and these words wait for a lawyer's look
 * (docs/SELLING.md).
 */
export const MEMBER_EMAIL_WORDS = {
  /** When Buildbase gives no name for the page. */
  someone: 'the page you joined',
  each: (price: Money, yearly: boolean) =>
    `${price} a ${yearly ? 'year' : 'month'}, plus any tax`,
  trial: {
    subject: (seller: string) => `Your free trial with ${seller} has started`,
    body: (title: string, day: string, price: string) =>
      `Your free trial of ${title} has started. It’s free until ${day}. After that your card is charged ${price}, until you cancel. Cancel before ${day} and you pay nothing.`,
  },
  'trial-ends': {
    subject: (seller: string) => `Your free trial with ${seller} ends soon`,
    body: (title: string, day: string, price: string) =>
      `Your free trial of ${title} ends on ${day}. After that your card is charged ${price}, until you cancel. Cancel before ${day} and you pay nothing.`,
  },
  renewed: {
    subject: (seller: string) => `Your membership with ${seller} renewed`,
    body: (title: string, day: string) =>
      `Your membership renewed: ${title}. It’s paid until ${day}.`,
  },
  'year-ends': {
    subject: (seller: string) => `Your year with ${seller} renews soon`,
    body: (title: string, day: string, price: string) =>
      `Your yearly membership renews on ${day}: ${title}. Your card is charged that day: ${price}. Cancel before then and you won’t be charged.`,
  },
  /** Once a year to someone who pays by the month. */
  'each-year': {
    subject: (seller: string) => `You’re still a member of ${seller}`,
    body: (title: string, day: string, price: string) =>
      `A reminder we send once a year: you pay for ${title}, at ${price}, until you cancel. Your next payment is on ${day}.`,
  },
  cancelled: {
    subject: (seller: string) => `Your membership with ${seller} won’t renew`,
    body: (title: string, day: string) =>
      `Your membership won’t renew: ${title}. It ends on ${day}, and you won’t be charged again.`,
  },
  kept: {
    subject: (seller: string) => `Your membership with ${seller} goes on`,
    body: (title: string, day: string, price: string) =>
      `Your membership goes on: ${title}. The next payment is on ${day}, at ${price}.`,
  },
  ended: {
    subject: (seller: string) => `Your membership with ${seller} has ended`,
    body: (title: string) =>
      `Your membership has ended: ${title}. You won’t be charged again.`,
  },
  moved: {
    subject: (seller: string) => `Your membership with ${seller} changed`,
    // No day: a move that waited starts as its first month is charged.
    body: (title: string, price: string) =>
      `You’re now on ${title}, for ${price}.`,
  },
  manage: 'See, change or cancel your membership, signed in with this email:',
  look: 'See what you’ve bought, signed in with this email:',
  soldBy: (seller: string) => `Sold by ${seller}. Sent by Levuche for them.`,
} as const;

/**
 * A page's own affiliate program on the page itself (app#1018), read by
 * anyone before they sign in: only what the program and the fans' terms say.
 */
export const PROGRAM_PAGE_WORDS = {
  /** The link in the page's footer. */
  link: 'Affiliate program',
  title: (name: string) => `Share ${name} and earn`,
  lead: 'Join and get your own link to this page. When someone opens it and buys in the same visit, you earn a share of the sale.',
  earn: 'You earn',
  rises: 'It can go up as you bring more sales.',
  held: (days: number) =>
    days === 0
      ? 'Your share is paid once the sale goes through.'
      : `Your share is held for ${days === 1 ? '1 day' : `${days} days`}, in case the buyer gets a refund. Then it’s paid to you.`,
  paidBy: (ways: string) => `You’re paid through ${ways}.`,
  ways: {
    transfer: 'Stripe',
    paypal: 'PayPal',
    wise_export: 'Wise',
    manual: 'the page’s owner',
  },
  approval: 'The page’s owner says yes to each person before they earn.',
  open: 'You can share as soon as you join.',
  who: 'You need to be 18 or older, and you don’t earn on what you buy yourself.',
  join: 'Join the program',
  account: 'You join with your email. It’s free.',
  terms: 'Read the terms',
  termsTitle: 'Terms for sharing this page',
  version: (version: string) => `Version ${version}`,
  back: (name: string) => `Back to ${name}`,
  busy: 'This can’t be shown right now. Please try again in a minute.',
} as const;
