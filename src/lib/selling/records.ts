/**
 * The selling records (#186, migrations/0017_selling.sql): a creator's
 * acceptance of the Seller terms, their Put on sale presses, and buyers'
 * consents. Insert and read only: no update or delete exists here, and the
 * database refuses one anyway. Writes from an AI agent are refused with
 * 403 before they reach the database (plan D10): agents never accept or
 * confirm anything for a creator.
 *
 * siteStore(db, { workspaceId }).selling is the creator side, kept to one
 * workspace like the rest of siteStore. recordBuyerConsent is the buyer
 * side, for /buy, which has no workspace of its own.
 */
import type { D1Database } from '@cloudflare/workers-types';
import {
  hasConsentText,
  sellerPart,
  sellingDb,
  type SellingEnv,
} from './db.ts';
import { storedMode, type Acceptance, type SaleCard } from './current.ts';
import { legalTextHash } from './seller-terms-text.ts';
import { MEMBERSHIP_TYPE, readMembershipText } from './memberships.ts';
import { readServiceText, SERVICE_TYPE } from './services.ts';
import { readChoices } from './shipped.ts';
import {
  CREATOR_AGREEMENTS,
  type BuyerConsentKind,
  type CreatorAgreement,
  isBuyerConsentKind,
  isCreatorAgreement,
} from './decisions.ts';

/** Who is writing: the creator, from the dashboard or through an agent. */
export interface RecordActor {
  userId: string;
  via: 'dashboard' | 'agent';
}

/** A write an agent may not make: answered with 403. */
export class AgentRefused extends Error {
  readonly status = 403;
  constructor() {
    super(
      'Only the creator can do this, in Levuche: an agent can’t accept or confirm anything.'
    );
    this.name = 'AgentRefused';
  }
}

/** Throws AgentRefused unless a person in the dashboard is writing. */
export function personOnly(actor: RecordActor) {
  if (actor.via !== 'dashboard') throw new AgentRefused();
}

const isHash = (value: string) => /^[0-9a-f]{64}$/.test(value);

export interface Consent {
  id: string;
  userId: string;
  kind: CreatorAgreement;
  docSlug: string;
  version: string;
  textHash: string;
  acceptedAt: string;
  country: string | null;
  via: 'dashboard';
  /** The fee rule shown when they agreed (fees.ts feeRuleText), if any. */
  feeRuleHash: string | null;
  feeRule: string | null;
  /**
   * The agent's request it was confirmed from (#786), and that agent's own
   * name, or null when the person agreed in the dashboard themselves.
   */
  requestId: string | null;
  agentName: string | null;
}

export interface SaleConfirmation extends SaleCard {
  id: string;
  blockId: string;
  feeRuleHash: string;
  termsVersion: string;
  userId: string;
  confirmedAt: string;
  /** The agent's request it was confirmed from (#786), if any. */
  requestId: string | null;
  agentName: string | null;
}

/**
 * The agent's request a record was confirmed from (#786): its id and the
 * agent's own name, both checked, or nulls.
 */
export interface FromRequest {
  requestId: string;
  agentName?: string | null;
}

function fromRequest(from: FromRequest | null | undefined) {
  if (!from || !/^[0-9a-f]{32}$/.test(from.requestId))
    return { requestId: null, agentName: null };
  const name =
    typeof from.agentName === 'string'
      ? from.agentName.trim().slice(0, 80)
      : '';
  return { requestId: from.requestId, agentName: name || null };
}

export interface BuyerConsent {
  id: string;
  orderId: string;
  blockId: string;
  itemId: string;
  kind: BuyerConsentKind;
  wordingVersion: string;
  consentedAt: string;
}

const CONSENT = `SELECT id, user_id AS userId, kind, doc_slug AS docSlug,
  version, text_hash AS textHash, accepted_at AS acceptedAt, country, via,
  fee_rule_hash AS feeRuleHash, fee_rule AS feeRule,
  request_id AS requestId, agent_name AS agentName
  FROM consents`;

const CONFIRMATION = `SELECT id, block_id AS blockId, item_id AS itemId,
  variant_id AS variantId, price_id AS priceId, amount, currency,
  type_key AS typeKey, price_mode AS priceMode, minimum, suggested,
  maximum, choices, minutes, service, membership, fee_rule_hash AS feeRuleHash,
  terms_version AS termsVersion, user_id AS userId,
  confirmed_at AS confirmedAt, request_id AS requestId,
  agent_name AS agentName FROM sale_confirmations`;

const OWN = 'site_id IN (SELECT id FROM sites WHERE workspace_id = ?1)';

/** The creator side of the records, for one workspace's site. */
export function sellingRecords(db: D1Database, workspaceId: string) {
  return {
    /**
     * Records the creator accepting an agreement for the page: the
     * version and the hash of the exact text shown. The id, or null when
     * the site isn't this workspace's or the input doesn't fit.
     */
    async recordConsent(
      actor: RecordActor,
      siteId: string,
      given: {
        kind: CreatorAgreement;
        version: string;
        textHash: string;
        country?: string | null;
        /** The fee rule shown with it: its text and that text's sha256. */
        fee?: { hash: string; rule: string } | null;
        /** The agent's request it was confirmed from, if any (#786). */
        from?: FromRequest | null;
      }
    ): Promise<string | null> {
      personOnly(actor);
      if (!isCreatorAgreement(given.kind) || !isHash(given.textHash))
        return null;
      if (given.fee && !isHash(given.fee.hash)) return null;
      const country =
        given.country && /^[A-Z]{2}$/.test(given.country)
          ? given.country
          : null;
      const id = crypto.randomUUID();
      const from = fromRequest(given.from);
      const { meta } = await db
        .prepare(
          `INSERT INTO consents
           (id, site_id, user_id, kind, doc_slug, version, text_hash, country,
            via, fee_rule_hash, fee_rule, request_id, agent_name)
           SELECT ?3, id, ?4, ?5, ?6, ?7, ?8, ?9, 'dashboard', ?10, ?11, ?12,
            ?13
           FROM sites
           WHERE id = ?2 AND workspace_id = ?1 AND status != 'deleted'`
        )
        .bind(
          workspaceId,
          siteId,
          id,
          actor.userId,
          given.kind,
          CREATOR_AGREEMENTS[given.kind].docSlug,
          given.version,
          given.textHash,
          country,
          given.fee?.hash ?? null,
          given.fee?.rule ?? null,
          from.requestId,
          from.agentName
        )
        .run();
      return meta.changes > 0 ? id : null;
    },

    /** Every acceptance on the page, oldest first. */
    consents: async (siteId: string): Promise<Consent[]> =>
      (
        await db
          .prepare(
            `${CONSENT} WHERE ${OWN} AND site_id = ?2
             ORDER BY accepted_at, rowid`
          )
          .bind(workspaceId, siteId)
          .all<Consent>()
      ).results,

    /** The page's latest acceptance of one agreement, for pageTermsCurrent. */
    async acceptance(
      siteId: string,
      kind: CreatorAgreement
    ): Promise<Acceptance | null> {
      return db
        .prepare(
          `SELECT version, text_hash AS textHash FROM consents
           WHERE ${OWN} AND site_id = ?2 AND kind = ?3
           ORDER BY accepted_at DESC, rowid DESC LIMIT 1`
        )
        .bind(workspaceId, siteId, kind)
        .first<Acceptance>();
    },

    /**
     * Records a Put on sale press on one section: what its sale card
     * showed. The id, or null when the site isn't this workspace's or the
     * input doesn't fit.
     */
    async recordSaleConfirmation(
      actor: RecordActor,
      siteId: string,
      given: {
        blockId: string;
        card: SaleCard;
        feeRuleHash: string;
        termsVersion: string;
        /** The agent's request it was confirmed from, if any (#786). */
        from?: FromRequest | null;
      }
    ): Promise<string | null> {
      personOnly(actor);
      const { card } = given;
      if (
        !isHash(given.feeRuleHash) ||
        !Number.isInteger(card.amount) ||
        card.amount < 0 ||
        !/^[a-zA-Z]{3}$/.test(card.currency) ||
        ![undefined, 'fixed', 'pwyw', 'free'].includes(card.priceMode) ||
        // A free claim is 0, and nothing else is (#365).
        (card.priceMode === 'free' && card.amount !== 0) ||
        // A shipped product's prices (#349), as shipped.ts writes them.
        (typeof card.choices === 'string' && !readChoices(card.choices)) ||
        [card.minimum, card.suggested, card.maximum, card.minutes].some(
          (one) =>
            one !== undefined &&
            one !== null &&
            (!Number.isInteger(one) || one < 0)
        ) ||
        // Custom work keeps its details; nothing else has any (#348).
        (card.typeKey === SERVICE_TYPE
          ? !readServiceText(card.service)
          : Boolean(card.service)) ||
        // So does a membership (#346).
        (card.typeKey === MEMBERSHIP_TYPE
          ? !readMembershipText(card.membership)
          : Boolean(card.membership))
      )
        return null;
      const id = crypto.randomUUID();
      const from = fromRequest(given.from);
      const { meta } = await db
        .prepare(
          `INSERT INTO sale_confirmations
           (id, site_id, block_id, item_id, variant_id, price_id, amount,
            currency, type_key, fee_rule_hash, terms_version, user_id,
            price_mode, minimum, suggested, maximum, request_id, agent_name,
            choices, minutes, service, membership)
           SELECT ?3, s.id, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13,
            ?14, ?15, ?16, ?17, ?18, ?19, ?20, ?21, ?22, ?23
           FROM sites s WHERE s.id = ?2 AND s.workspace_id = ?1
           AND s.status != 'deleted'`
        )
        .bind(
          workspaceId,
          siteId,
          id,
          given.blockId,
          card.itemId,
          card.variantId,
          card.priceId,
          card.amount,
          card.currency.toLowerCase(),
          card.typeKey,
          given.feeRuleHash,
          given.termsVersion,
          actor.userId,
          // A free claim is kept as fixed at 0 (storedMode, #365).
          storedMode(card),
          card.minimum ?? null,
          card.suggested ?? null,
          card.maximum ?? null,
          from.requestId,
          from.agentName,
          card.choices ?? null,
          card.minutes ?? null,
          card.service ?? null,
          card.membership ?? null
        )
        .run();
      return meta.changes > 0 ? id : null;
    },

    /** Every Put on sale press on the page, oldest first. */
    saleConfirmations: async (siteId: string): Promise<SaleConfirmation[]> =>
      (
        await db
          .prepare(
            `${CONFIRMATION} WHERE ${OWN} AND site_id = ?2
             ORDER BY confirmed_at, rowid`
          )
          .bind(workspaceId, siteId)
          .all<SaleConfirmation>()
      ).results,

    /** A section's latest press, for cardCurrent; null when never pressed. */
    latestConfirmation: async (
      siteId: string,
      blockId: string
    ): Promise<SaleConfirmation | null> =>
      db
        .prepare(
          `${CONFIRMATION} WHERE ${OWN} AND site_id = ?2 AND block_id = ?3
           ORDER BY confirmed_at DESC, rowid DESC LIMIT 1`
        )
        .bind(workspaceId, siteId, blockId)
        .first<SaleConfirmation>(),

    /** The presses a published version carries (its pins). */
    pinnedSales: async (
      siteId: string,
      version: number
    ): Promise<SaleConfirmation[]> =>
      (
        await db
          .prepare(
            `SELECT c.id, c.block_id AS blockId, c.item_id AS itemId,
             c.variant_id AS variantId, c.price_id AS priceId, c.amount,
             c.currency, c.type_key AS typeKey, c.price_mode AS priceMode,
             c.minimum, c.suggested, c.maximum, c.choices, c.minutes,
             c.service, c.membership,
             c.fee_rule_hash AS feeRuleHash, c.terms_version AS termsVersion,
             c.user_id AS userId, c.confirmed_at AS confirmedAt
             FROM version_sales p
             JOIN sale_confirmations c ON c.id = p.confirmation_id
             WHERE p.${OWN} AND p.site_id = ?2 AND p.version = ?3
             ORDER BY c.block_id`
          )
          .bind(workspaceId, siteId, version)
          .all<SaleConfirmation>()
      ).results,
  };
}

/**
 * Buyers' consents on a page of this workspace, newest first: no buyer's
 * details. None for another workspace's page.
 */
export async function buyerConsents(
  env: SellingEnv,
  workspaceId: string,
  siteId: string,
  limit = 100
): Promise<BuyerConsent[]> {
  const own = await env.DB.prepare(
    'SELECT 1 AS yes FROM sites WHERE id = ?2 AND workspace_id = ?1'
  )
    .bind(workspaceId, siteId)
    .first();
  if (!own) return [];
  const selling = sellingDb(env);
  const { results } = await selling
    .prepare(
      `SELECT id, order_id AS orderId, block_id AS blockId,
       item_id AS itemId, kind, wording_version AS wordingVersion,
       consented_at AS consentedAt FROM buyer_consents WHERE site_id = ?1
       ORDER BY consented_at DESC, rowid DESC LIMIT ?2`
    )
    .bind(siteId, limit)
    .all<BuyerConsent>();
  return results;
}

/**
 * Records a buyer's consent on /buy, such as the EU digital-content
 * waiver: the order, the section, the wording version and the hash of the
 * words (once the table has a place for it). Never an email, a name or an
 * address. Once per order and kind: a second answer for the
 * same order keeps the first and answers false.
 */
export async function recordBuyerConsent(
  env: SellingEnv,
  given: {
    orderId: string;
    siteId: string;
    /** Whose order it is (sellerOf). */
    sellerId: string | null;
    blockId: string;
    itemId: string;
    kind: BuyerConsentKind;
    wordingVersion: string;
    /** The words they ticked (consent-texts.ts). */
    text: string;
  }
): Promise<boolean> {
  if (!isBuyerConsentKind(given.kind)) return false;
  const site = await env.DB.prepare('SELECT 1 AS yes FROM sites WHERE id = ?1')
    .bind(given.siteId)
    .first();
  if (!site) return false;
  const selling = sellingDb(env);
  const seller = await sellerPart(selling, given.sellerId, 8);
  const text = (await hasConsentText(selling))
    ? [await legalTextHash(given.text)]
    : [];
  const { meta } = await selling
    .prepare(
      `INSERT INTO buyer_consents
       (id, order_id, site_id, block_id, item_id, kind, wording_version${seller.column}${text.length ? ', text_hash' : ''})
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7${seller.value}${text.length ? `, ?${8 + seller.bind.length}` : ''})
       ON CONFLICT (order_id, kind) DO NOTHING`
    )
    .bind(
      crypto.randomUUID(),
      given.orderId,
      given.siteId,
      given.blockId,
      given.itemId,
      given.kind,
      given.wordingVersion,
      ...seller.bind,
      ...text
    )
    .run();
  return meta.changes > 0;
}
