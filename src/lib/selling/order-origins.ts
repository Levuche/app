/*
 * Where an order came from (order_origins, migration 0100): the page, the
 * section and the version that sold it, the language it was drawn in, and
 * the texts the buyer was shown, by their hashes. The buy page writes it
 * once Buildbase made the order; it can't be changed after, so a row that
 * can't be whole isn't written. Ids and hashes only, nothing of the buyer.
 *
 * The same facts can go along with the checkout as the order's `metadata`,
 * so an order whose row was lost can still be told apart later. Relative
 * imports only: the sites Worker uses it.
 */
import type { SiteSnapshot } from '../db.ts';
import { themeLanguage } from '../language-tag.ts';
import type { PinnedPolicy } from '../policy-pins.ts';
import { type AgreementVersion, versionInEffect } from './current.ts';
import { sellingDb, type SellingEnv } from './db.ts';
import { BUYING_TERMS_VERSIONS } from './decisions.ts';

/** What a press on Buy knows about where it happened. */
export interface OrderOrigin {
  siteId: string;
  /** The live version it was sold from. */
  version: number;
  pageId: string | null;
  blockId: string;
  itemId: string;
  typeKey: string;
  /** The Put on sale press it is sold at (sale_confirmations.id). */
  pressId: string;
  /** The language the page is drawn in, as its `lang`. */
  locale: string;
  /** "Buying from a creator" as it stands now; null before the first one. */
  terms: Pick<AgreementVersion, 'version' | 'textHash'> | null;
  /** The written policies this version shows. */
  policies: readonly PinnedPolicy[];
}

/** The origin of an order of `blockId`, from the version that sells it. */
export function originOf(
  {
    snapshot,
    ...given
  }: Omit<OrderOrigin, 'pageId' | 'locale' | 'terms'> & {
    snapshot: Pick<SiteSnapshot, 'pages' | 'theme'>;
  },
  now = new Date()
): OrderOrigin {
  return {
    ...given,
    pageId:
      snapshot.pages.find((page) =>
        page.blocks.some((block) => block.id === given.blockId)
      )?.id ?? null,
    locale: themeLanguage(snapshot.theme),
    terms: versionInEffect(BUYING_TERMS_VERSIONS, now),
  };
}

/** SHA-256 of a creator's policy as published, lower-case hex. */
export async function policyTextHash({
  title,
  body,
}: Pick<PinnedPolicy, 'title' | 'body'>): Promise<string> {
  // This recipe never changes: hashes kept with orders were made by it.
  const bytes = new TextEncoder().encode(JSON.stringify({ title, body }));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0')
  ).join('');
}

/** The deploy's setting, as a Worker's env holds it. */
export interface OrderMetadataEnv {
  /**
   * "on" once the environment's Buildbase takes `metadata` on a checkout,
   * and `mayDiffer` with it (one press, one order: buy-nonce.ts).
   * One that doesn't refuses the whole checkout for it, so nobody could buy.
   */
  ORDER_METADATA?: string;
}

/** Whether checkouts carry where they came from. */
export const orderMetadataOn = (env: OrderMetadataEnv) =>
  env.ORDER_METADATA?.trim() === 'on';

/**
 * The origin as an order's `metadata`: short texts by name. `news` is the
 * version of the words when the buyer ticked the box for emails.
 */
export function originMetadata(
  origin: OrderOrigin,
  news: string | null
): Record<string, string> {
  return {
    lv_site: origin.siteId,
    lv_version: String(origin.version),
    ...(origin.pageId ? { lv_page: origin.pageId } : {}),
    lv_block: origin.blockId,
    lv_press: origin.pressId,
    lv_locale: origin.locale,
    ...(origin.terms ? { lv_terms: origin.terms.version } : {}),
    ...(news ? { lv_news: news } : {}),
  };
}

/**
 * Keeps an order's origin. The first row for an order stays: a press sent
 * twice answers false the second time. Throws when the row can't be whole
 * (no seller, no terms, no such site) or can't be written; the caller sells
 * all the same.
 */
export async function recordOrderOrigin(
  env: SellingEnv,
  {
    orderId,
    sellerId,
    origin,
  }: {
    orderId: string;
    /** Whose order it is (sellerOf). */
    sellerId: string | null;
    origin: OrderOrigin;
  }
): Promise<boolean> {
  if (!sellerId) throw new Error('An order has no seller');
  if (!origin.terms) throw new Error('No buying terms are in effect');
  const [site, policies] = await Promise.all([
    env.DB.prepare(
      'SELECT workspace_id AS workspaceId FROM sites WHERE id = ?1'
    )
      .bind(origin.siteId)
      .first<{ workspaceId: string }>(),
    Promise.all(
      origin.policies.map(async (one) => ({
        kind: one.kind,
        policyId: one.policyId,
        versionId: one.versionId,
        number: one.number,
        hash: await policyTextHash(one),
      }))
    ),
  ]);
  if (!site) throw new Error('An order has no site');
  const selling = sellingDb(env);
  const { meta } = await selling
    .prepare(
      `INSERT INTO order_origins
       (order_id, seller_id, site_id, workspace_id, site_version, page_id,
        block_id, item_id, type_key, confirmation_id, policies,
        buyer_terms_version, buyer_terms_hash, locale, source)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14,
        'buy')
       ON CONFLICT (order_id) DO NOTHING`
    )
    .bind(
      orderId,
      sellerId,
      origin.siteId,
      site.workspaceId,
      origin.version,
      origin.pageId,
      origin.blockId,
      origin.itemId,
      origin.typeKey,
      origin.pressId,
      JSON.stringify(policies),
      origin.terms.version,
      origin.terms.textHash,
      origin.locale
    )
    .run();
  return meta.changes > 0;
}
