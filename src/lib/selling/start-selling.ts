/**
 * Start selling (#187): the checklist a creator works through once to sell
 * on a page, in this order, each step ticked when it's done.
 *
 * 1. Buy your page: `paid`, as Buildbase says (getSite).
 * 2. Agree to the Seller terms: the page's Seller terms are current
 *    (pageTermsCurrent over its consents rows) and its account holder is
 *    still on the team.
 * 3. Set up payments with Stripe: the page's seller can sell (Buildbase's
 *    seller abilities), in Buildbase's embedded seller screen.
 * 4. Add your contact email: how buyers reach the seller, as saved in the
 *    draft (seller-contact.ts). Publish refuses a page that sells without
 *    it, so it's asked for here first (#1516).
 * 5. Add your Terms, Refund and Privacy policies: linked or written.
 * 6. Add your first product: a published or unlisted item (a draft
 *    doesn't count, and the step's body says so), made in
 *    Buildbase's embedded products screen.
 *
 * While Buildbase asks sellers who they are by law (#1554,
 * `selling.needsSellerDetails`), step 4 comes before payments and also
 * asks the legal name, person or business and address
 * (seller-contact.ts), which the payments step passes to Buildbase's own
 * Start selling form so nothing is asked twice. A seller who already sells
 * is asked it here once, and nothing they sell stops meanwhile. Without
 * the setting (an older Buildbase), the steps are as before.
 *
 * The step to do now is the first not done. Every read fails closed: if
 * any answer is missing the page says it can't check and ticks nothing.
 * Buildbase's own seller states never show here, so a seller waiting on
 * anything (onboarding, pending) is simply "not done".
 */
import {
  type SellerState,
  type SellerStopped,
  readSeller,
  sellingPolicies,
  sellingPolicyDrafts,
} from '../selling.ts';
import type { WrittenPolicy } from '../legal.ts';
import { readSellerContact } from '../seller-contact.ts';
import { pageTermsCurrent } from './current.ts';
import type { SellerTermsVersion } from './decisions.ts';
import {
  type BuildbaseFeeRule,
  feeRuleHash,
  feeRuleText,
  type MinorAmount,
  readFeeRule,
} from './fees.ts';
import { type FeeYear, readFeeLimit, readFeeYear } from './fee-year.ts';
import { sellingRecords } from './records.ts';
import { type ShownTerms, shownTerms } from './seller-terms-text.ts';
import {
  agreementsSkipped,
  type SellingEnv,
  sellingVisible,
} from './switches.ts';
import type { D1Database } from '@cloudflare/workers-types';

/** The six steps, in the order they're done. */
export const START_STEPS = [
  'buyPage',
  'sellerTerms',
  'payments',
  'contact',
  'policies',
  'firstProduct',
] as const;

export type StartStep = (typeof START_STEPS)[number];

/**
 * The steps in the order they're done: who sells (the contact step) before
 * payments while Buildbase asks for it (#1554), else START_STEPS.
 */
export function startStepOrder(needsDetails: boolean): readonly StartStep[] {
  return needsDetails
    ? [
        'buyPage',
        'sellerTerms',
        'contact',
        'payments',
        'policies',
        'firstProduct',
      ]
    : START_STEPS;
}

/**
 * The words a step goes by: the contact step is "who sells" while
 * Buildbase asks for it (#1554), as it asks more than the email then.
 */
export const startStepWords = (
  step: StartStep,
  needsDetails: boolean | undefined
): StartStep | 'whoSells' =>
  step === 'contact' && needsDetails ? 'whoSells' : step;

/** What the steps are worked out from. */
export interface StartFacts {
  paid: boolean;
  /** Seller terms current for the page, with its holder on the team. */
  termsAgreed: boolean;
  /** The page's seller can sell. */
  canSell: boolean;
  /**
   * It was set up and can't sell now, and why (SellerState). Its orders,
   * products and payouts still show; a pause by the team isn't a step the
   * creator can do, so payments stays ticked then.
   */
  stopped?: SellerStopped;
  /** An email buyers can write to is saved. */
  contact: boolean;
  /**
   * Buildbase asks sellers who they are by law (#1554,
   * `selling.needsSellerDetails`); absent or false from an older one.
   */
  needsDetails?: boolean;
  /** A legal or business name is saved with the contact (#1554). */
  whoSells?: boolean;
  policies: { terms: boolean; refund: boolean; privacy: boolean };
  /** Policies with a draft waiting that doesn't count until published. */
  policyDrafts?: { terms: boolean; refund: boolean; privacy: boolean };
  /** Published or unlisted products. */
  products: number;
}

export interface StartSteps {
  /** Each step, in the order they're done (startStepOrder). */
  steps: { step: StartStep; done: boolean }[];
  /** The step to do now; null once every step is done (Ready). */
  current: StartStep | null;
}

/** The checklist for `facts`. */
export function startSellingSteps(facts: StartFacts): StartSteps {
  const done: Record<StartStep, boolean> = {
    buyPage: facts.paid,
    sellerTerms: facts.termsAgreed,
    payments: facts.canSell || facts.stopped === 'team',
    // While Buildbase asks who sells, the email alone isn't the step.
    contact: facts.contact && (!facts.needsDetails || Boolean(facts.whoSells)),
    policies:
      facts.policies.terms && facts.policies.refund && facts.policies.privacy,
    firstProduct: facts.products > 0,
  };
  const steps = startStepOrder(Boolean(facts.needsDetails)).map((step) => ({
    step,
    done: done[step],
  }));
  return {
    steps,
    current: steps.find((one) => !one.done)?.step ?? null,
  };
}

/** Where Start selling's outside facts come from. */
export interface StartSellingSources {
  seller(workspaceId: string): Promise<SellerState | null>;
  feeRule(workspaceId: string): Promise<BuildbaseFeeRule | null>;
  /** How many of the workspace's products a buyer can reach. */
  products(workspaceId: string): Promise<number>;
  /**
   * Buildbase asks sellers who they are by law (#1554,
   * `selling.needsSellerDetails` on the same answer as the seller). Absent:
   * never asked.
   */
  needsDetails?(workspaceId: string): Promise<boolean>;
  /**
   * The most Levuche's fee takes from a page in a year, and the page's year
   * so far (fee-year.ts), on the same answer as the seller. Absent, or null
   * parts: no limit.
   */
  feeYear?(workspaceId: string): Promise<FeeLimitAndYear>;
  termsVersions():
    readonly SellerTermsVersion[] | Promise<readonly SellerTermsVersion[]>;
  /** The Seller terms doc's Markdown, null when it isn't published. */
  termsDoc(): Promise<string | null>;
}

/** The yearly limit on the fee, and this page's year with it. */
export interface FeeLimitAndYear {
  limit: MinorAmount | null;
  year: FeeYear | null;
}

const NO_LIMIT: FeeLimitAndYear = { limit: null, year: null };

/** How long one Buildbase answer may take. */
const TIMEOUT_MS = 5000;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Buildbase's seller, fee rule and products, as the signed-in creator's
 * session (`workspaces.selling.list`, `workspaces.items.list`, both
 * needing `workspace:selling:view`). One selling read serves both the
 * seller and the fee rule.
 */
export function buildbaseStartSelling({
  serverUrl,
  sessionId,
  fetchFn = fetch,
}: {
  serverUrl: string;
  sessionId: string | null | undefined;
  fetchFn?: typeof fetch;
}): Pick<
  StartSellingSources,
  'seller' | 'feeRule' | 'feeYear' | 'products' | 'needsDetails'
> {
  const base = serverUrl.replace(/\/+$/, '');
  const get = async (path: string) => {
    if (!sessionId) throw new Error(`No session for ${path}`);
    const answer = await fetchFn(`${base}${path}`, {
      headers: { 'x-session-id': sessionId, accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!answer.ok)
      throw new Error(`Buildbase answered ${answer.status} for ${path}`);
    return (await answer.json()) as unknown;
  };
  const selling = new Map<string, Promise<unknown>>();
  const sellingOf = (workspaceId: string) => {
    if (!selling.has(workspaceId))
      selling.set(
        workspaceId,
        get(
          `/api/v1/public/workspaces/${encodeURIComponent(workspaceId)}/selling`
        )
      );
    return selling.get(workspaceId)!;
  };
  return {
    seller: async (workspaceId) => readSeller(await sellingOf(workspaceId)),
    async feeRule(workspaceId) {
      const body = await sellingOf(workspaceId);
      if (!isRecord(body) || !isRecord(body.selling))
        throw new Error('Not a selling answer');
      return readFeeRule(body.selling.feeRule ?? null);
    },
    async feeYear(workspaceId) {
      const body = await sellingOf(workspaceId);
      if (!isRecord(body)) return NO_LIMIT;
      return {
        limit: isRecord(body.selling)
          ? readFeeLimit(body.selling.feeYearlyLimit)
          : null,
        year: isRecord(body.seller) ? readFeeYear(body.seller.feeYear) : null,
      };
    },
    async needsDetails(workspaceId) {
      const body = await sellingOf(workspaceId);
      // Only `true` asks: an older Buildbase sends nothing (#1554).
      return (
        isRecord(body) &&
        isRecord(body.selling) &&
        body.selling.needsSellerDetails === true
      );
    },
    async products(workspaceId) {
      const body = await get(
        `/api/v1/public/workspaces/${encodeURIComponent(workspaceId)}/items?limit=1`
      );
      const counts =
        isRecord(body) && isRecord(body.counts) ? body.counts : null;
      if (!counts) throw new Error('Not an items answer');
      const count = (key: string) =>
        typeof counts[key] === 'number' ? (counts[key] as number) : 0;
      return count('published') + count('unlisted');
    },
  };
}

/** The fee rule shown with the terms, as a consents row keeps it. */
export interface ShownFee {
  rule: BuildbaseFeeRule | null;
  hash: string;
  text: string;
}

export interface StartSelling extends StartSteps {
  /** The page may sell at all (deploy setting and the selling pilot). */
  open: boolean;
  facts: StartFacts;
  /** The Seller terms to show, read only while that step is to do. */
  terms: ShownTerms | null;
  /**
   * Levuche's fee rule now, for the worked example, read only while the
   * terms step is to do; null when it couldn't be read (the page then says
   * the fee can't be shown, and Agree can't go ahead).
   */
  fee: ShownFee | null;
  /** The yearly limit on the fee and the page's year; null parts for none. */
  feeYear: FeeLimitAndYear;
}

export interface StartSellingLoad {
  db: D1Database;
  workspaceId: string;
  site: { id: string; sellingAllowed: boolean; sellingHolder: string | null };
  paid: boolean;
  /** The workspace's members' user ids, to find the account holder. */
  members: ReadonlySet<string>;
  /** The page's policy links and contact (sites.legal), as saved. */
  legal: unknown;
  /** Its written policies (policyStore.list). */
  written: readonly WrittenPolicy[];
  env: SellingEnv;
  sources: StartSellingSources;
  /** Told when the terms' text changed under a known version. */
  onTermsChanged?: (terms: ShownTerms) => void | Promise<void>;
  /** Told Buildbase's seller of this page, as soon as there is one. */
  onSeller?: (sellerId: string) => void;
  now?: Date;
}

function logRead(what: string, error: unknown) {
  console.error(
    JSON.stringify({
      message: `Start selling could not read ${what}`,
      error: error instanceof Error ? error.message : 'unknown',
    })
  );
}

/** The fee rule as shown: its text and hash, as the consents row keeps. */
export async function shownFee(
  rule: BuildbaseFeeRule | null
): Promise<ShownFee> {
  return { rule, hash: await feeRuleHash(rule), text: feeRuleText(rule) };
}

/**
 * Start selling for a page, or null when anything it must read didn't
 * answer (fail closed: nothing is ticked or offered).
 */
export async function loadStartSelling(
  load: StartSellingLoad
): Promise<StartSelling | null> {
  const { db, workspaceId, site, sources } = load;
  const open = sellingVisible(site, load.env);
  try {
    const [consents, versions, seller, needsDetails, feeYear] =
      await Promise.all([
        sellingRecords(db, workspaceId).consents(site.id),
        sources.termsVersions(),
        open ? sources.seller(workspaceId) : null,
        open && sources.needsDetails
          ? sources.needsDetails(workspaceId)
          : false,
        open && sources.feeYear ? sources.feeYear(workspaceId) : NO_LIMIT,
      ]);
    if (seller?.id) load.onSeller?.(seller.id);
    const accepted = consents.filter((one) => one.kind === 'seller-terms');
    const holder = Boolean(
      site.sellingHolder && load.members.has(site.sellingHolder)
    );
    // Dev only: SELLING_SKIP_AGREEMENTS ticks the terms and the policies
    // (switches.ts). Production never skips.
    const skipped = agreementsSkipped(load.env);
    const termsAgreed =
      skipped ||
      (holder && pageTermsCurrent(accepted, versions, load.now).current);
    const canSell = Boolean(seller?.canSell);
    const contact = readSellerContact(load.legal);
    const facts: StartFacts = {
      paid: load.paid,
      termsAgreed,
      canSell,
      ...(seller?.stopped ? { stopped: seller.stopped } : {}),
      contact: contact !== null,
      needsDetails,
      whoSells: Boolean(contact?.legalName),
      policies: skipped
        ? { terms: true, refund: true, privacy: true }
        : sellingPolicies(load.legal, load.written),
      policyDrafts: skipped
        ? { terms: false, refund: false, privacy: false }
        : sellingPolicyDrafts(load.legal, load.written),
      // Products are made in the seller's own screen, once it can sell.
      products:
        open && (canSell || seller?.stopped)
          ? await sources.products(workspaceId)
          : 0,
    };
    const steps = startSellingSteps(facts);
    const wantTerms = open && !termsAgreed;
    const [terms, fee] = wantTerms
      ? await Promise.all([
          sources
            .termsDoc()
            .catch((error: unknown) => {
              // Shown as "can't be shown right now": nothing to agree to.
              logRead('the Seller terms', error);
              return null;
            })
            .then((doc) => shownTerms(doc, versions, load.now)),
          sources
            .feeRule(workspaceId)
            .then(shownFee)
            .catch((error: unknown) => {
              logRead('the fee', error);
              return null;
            }),
        ])
      : [null, null];
    if (terms?.state === 'text-changed')
      await Promise.resolve(load.onTermsChanged?.(terms)).catch(
        (error: unknown) => logRead('the staff alert', error)
      );
    return { ...steps, open, facts, terms, fee, feeYear };
  } catch (error) {
    console.error(
      JSON.stringify({
        message: 'Could not read Start selling',
        error: error instanceof Error ? error.message : 'unknown',
      })
    );
    return null;
  }
}
