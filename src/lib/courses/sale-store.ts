/*
 * What of a course is sold: tiers (offers), how each is paid (prices), who
 * learns together (runs) and which certificates it gives. No amount is here:
 * Buildbase has those. Held to one workspace's page like ./content-store.ts;
 * the caller has asked for `sell` first (certificates: `edit`).
 *
 * A tier is read live by everyone who has it, so a change here is a change
 * for them at once. One that would take lessons away from people is refused
 * until the creator says what happens to them.
 */
import type { D1Database } from '@cloudflare/workers-types';
import type { TierLoss } from './content-store.ts';
import { newId } from './ids.ts';
import { lostBy, placesOf } from './opens.ts';
import { offerProblems, type PublishProblem } from './publish-rules.ts';
import {
  inField,
  onlyIf,
  OWNED,
  type Refusal,
  refused,
  type Refused,
  type Scope,
  STEP,
  stoppedAsChanged,
  stoppedAsTaken,
} from './store-parts.ts';
import {
  type AccessTerm,
  type CertificateDesign,
  CERTIFICATE_STATES,
  checkAccessTerm,
  checkDesign,
  checkNeeds,
  checkOpens,
  checkTerms,
  checkWho,
  type FinishRule,
  isWord,
  type OldBuyerItem,
  type Opens,
  PRICE_KINDS,
  type PriceKind,
  type PriceWho,
  type Problem,
  readAccessTerm,
  readDesign,
  readNeeds,
  readOldBuyers,
  readOpens,
  readOutline,
  readState,
  readTerms,
  readWho,
  RUN_STATES,
  type RunState,
  SALE_STATES,
  type SaleState,
  TEACHER_CONTACTS,
  TEACHING_KINDS,
  type Terms,
  toStored,
} from './words.ts';

export const OFFERS_MAX = 12;
export const PRICES_MAX = 12;
export const CERTIFICATES_MAX = 10;

export interface Offer {
  id: string;
  courseId: string;
  position: number;
  name: string;
  description: string | null;
  opens: Opens;
  oldBuyers: OldBuyerItem[];
  places: number | null;
  terms: Terms & { readable: boolean };
  teachingKind: string | null;
  teacherContact: string | null;
  /** Send it back with a save. A buyer keeps the terms of their own. */
  termsRev: number;
  state: SaleState;
}
export interface Price {
  id: string;
  courseId: string;
  offerId: string;
  runId: string;
  name: string | null;
  /** `unknown`: of a later release. Not for sale here. */
  kind: PriceKind | 'unknown';
  access: AccessTerm | null;
  itemId: string | null;
  variantId: string | null;
  who: PriceWho;
  position: number;
  state: SaleState;
}
export interface Run {
  id: string;
  courseId: string;
  isDefault: boolean;
  name: string | null;
  mode: string;
  state: RunState;
  timezone: string | null;
  startsAt: string | null;
  endsAt: string | null;
  places: number | null;
}
export interface CertificateKind {
  id: string;
  courseId: string;
  position: number;
  name: string;
  needs: FinishRule[];
  design: CertificateDesign;
  designRev: number;
  state: (typeof CERTIFICATE_STATES)[number];
}

export const OFFER_COLUMNS = `o.id, o.course_id AS courseId, o.position, o.name,
  o.description, o.opens_json AS opens, o.old_buyers_json AS oldBuyers,
  o.places, o.terms_json AS terms, o.teaching_kind AS teachingKind,
  o.teacher_contact AS teacherContact, o.terms_rev AS termsRev, o.state`;
export type OfferRow = Omit<
  Offer,
  'opens' | 'oldBuyers' | 'terms' | 'state'
> & {
  opens: string;
  oldBuyers: string | null;
  terms: string;
  state: string;
};
export const toOffer = (row: OfferRow): Offer => ({
  ...row,
  opens: readOpens(row.opens),
  oldBuyers: readOldBuyers(row.oldBuyers),
  terms: readTerms(row.terms),
  state: readState(SALE_STATES, row.state, 'closed'),
});
export const PRICE_COLUMNS = `p.id, p.course_id AS courseId, p.offer_id AS offerId,
  p.run_id AS runId, p.name, p.kind, p.access_json AS access,
  p.item_id AS itemId, p.variant_id AS variantId, p.who_json AS who,
  p.position, p.state`;
export type PriceRow = Omit<Price, 'access' | 'who' | 'state' | 'kind'> & {
  access: string | null;
  who: string | null;
  state: string;
  kind: string;
};
export const toPrice = (row: PriceRow): Price => ({
  ...row,
  kind: isWord(PRICE_KINDS, row.kind) ? (row.kind as PriceKind) : 'unknown',
  access: readAccessTerm(row.access),
  who: readWho(row.who),
  state: readState(SALE_STATES, row.state, 'closed'),
});
export const RUN_COLUMNS = `r.id, r.course_id AS courseId, r.is_default AS isDefault,
  r.name, r.mode, r.state, r.timezone, r.starts_at AS startsAt,
  r.ends_at AS endsAt, r.places`;
export type RunRow = Omit<Run, 'isDefault' | 'state'> & {
  isDefault: 0 | 1;
  state: string;
};
export const toRun = (row: RunRow): Run => ({
  ...row,
  isDefault: row.isDefault === 1,
  state: readState(RUN_STATES, row.state, 'cancelled'),
});
export const CERTIFICATE_COLUMNS = `k.id, k.course_id AS courseId, k.position,
  k.name, k.needs_json AS needs, k.design_json AS design,
  k.design_rev AS designRev, k.state`;
export type CertificateRow = Omit<
  CertificateKind,
  'needs' | 'design' | 'state'
> & { needs: string; design: string; state: string };
export const toCertificate = (row: CertificateRow): CertificateKind => ({
  ...row,
  needs: readNeeds(row.needs),
  design: readDesign(row.design),
  state: readState(CERTIFICATE_STATES, row.state, 'off'),
});

export interface OfferChanges {
  name?: string;
  description?: string | null;
  opens?: Opens;
  terms?: Terms;
  /** "The first 50 of this tier". */
  places?: number | null;
  teachingKind?: string | null;
  teacherContact?: string | null;
}
export interface PriceChanges {
  name?: string | null;
  /** Another length than the tier's, for this price only. */
  access?: AccessTerm | null;
  who?: PriceWho;
}
export interface CertificateChanges {
  name?: string;
  needs?: FinishRule[];
  design?: CertificateDesign;
}

/** What a tier still needs before it can be sold. */
export type NotSellable =
  /** How long access lasts, or what is paid back: buyers must be told. */
  | 'access-missing'
  | 'refund-missing'
  /** Its terms hold a word this app doesn't know. */
  | 'cannot-read';

export type OfferSaved<Extra = object> =
  | ({ ok: true } & Extra)
  | Refused<Refusal | NotSellable>
  /** On sale, it must work with the course as it is live. */
  | { ok: false; reason: 'not-ready'; stops: PublishProblem[] }
  | { ok: false; reason: 'tier-loses'; losses: TierLoss[] };

type Values = Record<string, string | number | null>;

function offerValues(changes: OfferChanges) {
  const problems: Problem[] = [];
  const values: Values = {};
  if (changes.name !== undefined) {
    const name = changes.name.trim();
    if (!name) problems.push({ at: 'name', what: 'missing' });
    if (name.length > 60) problems.push({ at: 'name', what: 'too-long' });
    values.name = name;
  }
  if (changes.description !== undefined) {
    const text = changes.description?.trim() || null;
    if (text && text.length > 500)
      problems.push({ at: 'description', what: 'too-long' });
    values.description = text;
  }
  if (changes.opens) {
    const read = checkOpens(changes.opens);
    if (read.ok) values.opens_json = toStored(read.value);
    else problems.push(...inField('opens', read.problems));
  }
  if (changes.terms) {
    const read = checkTerms(changes.terms);
    if (read.ok) values.terms_json = toStored(read.value);
    else problems.push(...inField('terms', read.problems));
  }
  if (changes.places !== undefined) {
    if (!goodPlaces(changes.places))
      problems.push({ at: 'places', what: 'bad-value' });
    values.places = changes.places;
  }
  for (const [name, column, words] of [
    ['teachingKind', 'teaching_kind', TEACHING_KINDS],
    ['teacherContact', 'teacher_contact', TEACHER_CONTACTS],
  ] as const) {
    const value = changes[name];
    if (value === undefined) continue;
    if (value !== null && !isWord(words, value))
      problems.push({ at: name, what: 'unknown-word' });
    values[column] = value;
  }
  return { problems, values };
}

const goodPlaces = (places: number | null) =>
  places === null ||
  (Number.isSafeInteger(places) && places > 0 && places <= 1_000_000);

/** What a tier's terms must say before anyone can buy it. */
export function notSellable(
  terms: Terms & { readable?: boolean }
): NotSellable | null {
  if (terms.readable === false || terms.access?.t === 'unknown')
    return 'cannot-read';
  if (!terms.access) return 'access-missing';
  return terms.refund.length ? null : 'refund-missing';
}

export function saleStore(
  db: D1Database,
  { workspaceId }: Scope,
  clock: () => Date = () => new Date()
) {
  const now = () => clock().toISOString();
  const theirs = `c.deleted_at IS NULL AND ${OWNED}`;

  const sets = (values: Values, from: number) =>
    Object.keys(values)
      .map((name, i) => `${name} = ?${i + from}`)
      .join(', ');

  /** The course and its live outline, or null when it isn't theirs. */
  async function liveOf(courseId: string) {
    const row = await db
      .prepare(
        `SELECT c.id, c.site_id AS siteId, c.seller_id AS sellerId, c.state,
           c.published_release_id AS releaseId, r.outline_json AS outline
         FROM courses c
         LEFT JOIN course_releases r ON r.id = c.published_release_id
         WHERE c.id = ?2 AND ${theirs}`
      )
      .bind(workspaceId, courseId)
      .first<{
        id: string;
        siteId: string;
        sellerId: string;
        state: string;
        releaseId: string | null;
        outline: string | null;
      }>();
    return row && { ...row, outline: readOutline(row.outline) };
  }

  async function offer(offerId: string): Promise<Offer | null> {
    const row = await db
      .prepare(
        `SELECT ${OFFER_COLUMNS} FROM course_offers o
         JOIN courses c ON c.id = o.course_id WHERE o.id = ?2 AND ${theirs}`
      )
      .bind(workspaceId, offerId)
      .first<OfferRow>();
    return row && toOffer(row);
  }
  async function price(priceId: string): Promise<Price | null> {
    const row = await db
      .prepare(
        `SELECT ${PRICE_COLUMNS} FROM course_prices p
         JOIN courses c ON c.id = p.course_id WHERE p.id = ?2 AND ${theirs}`
      )
      .bind(workspaceId, priceId)
      .first<PriceRow>();
    return row && toPrice(row);
  }
  async function certificate(id: string): Promise<CertificateKind | null> {
    const row = await db
      .prepare(
        `SELECT ${CERTIFICATE_COLUMNS} FROM course_certificates k
         JOIN courses c ON c.id = k.course_id WHERE k.id = ?2 AND ${theirs}`
      )
      .bind(workspaceId, id)
      .first<CertificateRow>();
    return row && toCertificate(row);
  }

  /** The next free place at the end of a list, and how long it is. */
  async function endOf(
    table: 'course_offers' | 'course_prices' | 'course_certificates',
    column: 'course_id' | 'offer_id',
    id: string
  ) {
    const row = await db
      .prepare(
        `SELECT count(*) AS count, coalesce(max(position), 0) AS last
         FROM ${table} WHERE ${column} = ?1`
      )
      .bind(id)
      .first<{ count: number; last: number }>();
    return { count: row?.count ?? 0, position: (row?.last ?? 0) + STEP };
  }

  /** Whether an offer may be sold over the course as it's live. */
  const stopsFor = (
    id: string,
    opens: Opens,
    outline: NonNullable<Awaited<ReturnType<typeof liveOf>>>['outline']
  ) => (outline ? offerProblems({ id, opens }, placesOf(outline.items)) : []);

  async function certificateValues(
    { siteId, sellerId }: { siteId: string; sellerId: string },
    changes: CertificateChanges
  ) {
    const problems: Problem[] = [];
    const values: Values = {};
    if (changes.name !== undefined) {
      const name = changes.name.trim();
      if (!name) problems.push({ at: 'name', what: 'missing' });
      if (name.length > 80) problems.push({ at: 'name', what: 'too-long' });
      values.name = name;
    }
    if (changes.needs) {
      const read = checkNeeds(changes.needs);
      if (read.ok) values.needs_json = JSON.stringify(read.value);
      else problems.push(...inField('needs', read.problems));
    }
    if (changes.design) {
      const read = checkDesign(changes.design);
      if (!read.ok) problems.push(...inField('design', read.problems));
      else {
        values.design_json = toStored(read.value);
        const { logo } = read.value;
        const known =
          !logo ||
          (await db
            .prepare(
              `SELECT 1 AS yes FROM course_media
               WHERE id = ?1 AND site_id = ?2 AND seller_id = ?3
                 AND deleted_at IS NULL`
            )
            .bind(logo, siteId, sellerId)
            .first());
        if (!known) problems.push({ at: 'design.logo', what: 'bad-value' });
      }
    }
    return { problems, values };
  }
  const logoUse = (id: string, design?: CertificateDesign) =>
    design
      ? [
          db
            .prepare(
              `DELETE FROM course_media_uses
               WHERE used_by = 'certificate' AND used_id = ?1
                 AND version_id = ''`
            )
            .bind(id),
          ...(design.logo
            ? [
                db
                  .prepare(
                    `INSERT INTO course_media_uses (used_by, used_id, block_id, media_id)
                     VALUES ('certificate', ?1, 'logo', ?2)`
                  )
                  .bind(id, design.logo),
              ]
            : []),
        ]
      : [];
  /**
   * While a kind is given out, its logo is on certificates people have, so
   * the file is kept for good, whatever logo comes after it.
   */
  const keepLogo = (id: string) =>
    db
      .prepare(
        `INSERT INTO course_media_uses (used_by, used_id, version_id, block_id, media_id)
         SELECT 'certificate', id, 'given', 'logo', design_json ->> '$.logo'
         FROM course_certificates WHERE id = ?1 AND state = 'on'
           AND design_json ->> '$.logo' IS NOT NULL
         ON CONFLICT DO NOTHING`
      )
      .bind(id);

  return {
    offer,
    price,
    certificate,

    /** Every tier, closed ones too, in the creator's order. */
    async offers(courseId: string): Promise<Offer[]> {
      const { results } = await db
        .prepare(
          `SELECT ${OFFER_COLUMNS} FROM course_offers o
           JOIN courses c ON c.id = o.course_id
           WHERE o.course_id = ?2 AND ${theirs} ORDER BY o.position, o.id`
        )
        .bind(workspaceId, courseId)
        .all<OfferRow>();
      return results.map(toOffer);
    },

    /** A new tier, as a draft. It opens the whole course unless said. */
    async addOffer(
      courseId: string,
      input: OfferChanges & { name: string }
    ): Promise<{ ok: true; id: string } | Refused<Refusal | 'too-many'>> {
      const { problems, values } = offerValues({
        opens: { t: 'all', items: [], schedule: 'follow' },
        terms: { access: null, includes: [], refund: [] },
        ...input,
      });
      if (problems.length) return refused('bad-value', problems);
      if (!(await liveOf(courseId))) return refused('gone');
      const { count, position } = await endOf(
        'course_offers',
        'course_id',
        courseId
      );
      if (count >= OFFERS_MAX) return refused('too-many');
      const id = newId();
      const names = Object.keys(values);
      await db
        .prepare(
          `INSERT INTO course_offers (id, course_id, position, state, created_at,
             updated_at, ${names.join(', ')})
           VALUES (?1, ?2, ?3, 'draft', ?4, ?4,
             ${names.map((_, i) => `?${i + 5}`).join(', ')})`
        )
        .bind(id, courseId, position, now(), ...Object.values(values))
        .run();
      return { ok: true, id };
    },

    /**
     * Saves a tier, for everyone who has it and at once. `oldBuyers` says
     * what happens to lessons it loses, as in `publish`.
     */
    async saveOffer(
      offerId: string,
      changes: OfferChanges,
      termsRev: number,
      oldBuyers?: 'keep' | 'take'
    ): Promise<OfferSaved<{ termsRev: number }>> {
      const mine = await offer(offerId);
      if (!mine) return refused('gone');
      const { problems, values } = offerValues(changes);
      if (problems.length) return refused('bad-value', problems);
      if (mine.termsRev !== termsRev) return refused('changed');
      if (!Object.keys(values).length) return { ok: true, termsRev };
      const live = await liveOf(mine.courseId);
      if (!live) return refused('gone');
      const opens = values.opens_json
        ? readOpens(values.opens_json)
        : mine.opens;
      const terms = values.terms_json
        ? readTerms(values.terms_json)
        : mine.terms;
      if (mine.state === 'on_sale') {
        const missing = notSellable(terms);
        if (missing) return refused(missing);
        const stops = stopsFor(offerId, opens, live.outline);
        if (stops.length) return { ok: false, reason: 'not-ready', stops };
      }
      if (live.outline && mine.state !== 'draft') {
        const places = placesOf(live.outline.items);
        const items = lostBy(
          { opens: mine.opens, places },
          { opens, places }
        ).filter((id) => !mine.oldBuyers.some((one) => one.item === id));
        if (items.length && !oldBuyers)
          return {
            ok: false,
            reason: 'tier-loses',
            losses: [{ offer: offerId, items }],
          };
        if (items.length && oldBuyers === 'keep')
          values.old_buyers_json = JSON.stringify([
            ...mine.oldBuyers,
            ...items.map((item) => ({ item, bought_before: now() })),
          ]);
      }
      // A publish meanwhile may have moved a lesson out of it, and written
      // who keeps that one: then what was worked out here is old.
      const { meta } = await db
        .prepare(
          `UPDATE course_offers SET terms_rev = terms_rev + 1, updated_at = ?3,
             ${sets(values, 6)}
           WHERE id = ?1 AND terms_rev = ?2 AND state = ?4 AND EXISTS (
             SELECT 1 FROM courses c WHERE c.id = course_offers.course_id
               AND c.published_release_id IS ?5)`
        )
        .bind(
          offerId,
          termsRev,
          now(),
          mine.state,
          live.releaseId,
          ...Object.values(values)
        )
        .run();
      return meta.changes
        ? { ok: true, termsRev: termsRev + 1 }
        : refused('changed');
    },

    /** Puts the tiers in this order. Any left out go after them. */
    async orderOffers(
      courseId: string,
      ids: readonly string[]
    ): Promise<{ ok: true } | Refused> {
      if (!(await liveOf(courseId))) return refused('gone');
      await db
        .prepare(
          `UPDATE course_offers SET updated_at = ?3, position =
             coalesce((SELECT j.key + 1 FROM json_each(?2) j
                 WHERE j.value = course_offers.id) * ${STEP},
               position + ${OFFERS_MAX * 2 * STEP})
           WHERE course_id = ?1`
        )
        .bind(courseId, JSON.stringify(ids), now())
        .run();
      return { ok: true };
    },

    /**
     * Puts a tier on sale, or closes it, with its prices. Closing never
     * takes it from anyone who has it. It's never a draft again: somebody
     * may have bought it, and a draft loses lessons without a question.
     */
    async setOfferState(
      offerId: string,
      to: Exclude<SaleState, 'draft'>
    ): Promise<OfferSaved | Refused<'not-published'>> {
      const mine = await offer(offerId);
      if (!mine) return refused('gone');
      if (to === 'on_sale') {
        const live = await liveOf(mine.courseId);
        if (!live?.outline || live.state !== 'published')
          return refused('not-published');
        const missing = notSellable(mine.terms);
        if (missing) return refused(missing);
        const stops = stopsFor(offerId, mine.opens, live.outline);
        if (stops.length) return { ok: false, reason: 'not-ready', stops };
      }
      const [saved] = await db.batch([
        db
          .prepare(
            `UPDATE course_offers SET state = ?2, updated_at = ?3
             WHERE id = ?1 AND terms_rev = ?4 AND state = ?5`
          )
          .bind(offerId, to, now(), mine.termsRev, mine.state),
        ...(to === 'on_sale'
          ? []
          : [
              db
                .prepare(
                  `UPDATE course_prices SET state = 'closed', updated_at = ?2
                   WHERE offer_id = ?1 AND state = 'on_sale' AND changes() > 0`
                )
                .bind(offerId, now()),
            ]),
      ]);
      return saved.meta.changes ? { ok: true } : refused('changed');
    },

    /** Every price of a course, by tier. */
    async prices(courseId: string): Promise<Price[]> {
      const { results } = await db
        .prepare(
          `SELECT ${PRICE_COLUMNS} FROM course_prices p
           JOIN courses c ON c.id = p.course_id
           WHERE p.course_id = ?2 AND ${theirs}
           ORDER BY p.offer_id, p.position, p.id`
        )
        .bind(workspaceId, courseId)
        .all<PriceRow>();
      return results.map(toPrice);
    },

    /** A new way to pay for a tier, as a draft, in the course's open run. */
    async addPrice(
      offerId: string,
      input: PriceChanges & { kind: PriceKind }
    ): Promise<{ ok: true; id: string } | Refused<Refusal | 'too-many'>> {
      const { problems, values } = priceValues(input);
      if (!isWord(PRICE_KINDS, input.kind))
        problems.push({
          at: 'kind',
          what: Object.hasOwn(PRICE_KINDS, String(input.kind))
            ? 'not-yet'
            : 'unknown-word',
        });
      if (problems.length) return refused('bad-value', problems);
      const mine = await offer(offerId);
      if (!mine) return refused('gone');
      const { count, position } = await endOf(
        'course_prices',
        'offer_id',
        offerId
      );
      if (count >= PRICES_MAX) return refused('too-many');
      const id = newId();
      const names = Object.keys(values);
      const { meta } = await db
        .prepare(
          `INSERT INTO course_prices (id, course_id, offer_id, run_id, site_id,
             kind, position, state, created_at, updated_at
             ${names.map((name) => `, ${name}`).join('')})
           SELECT ?2, c.id, ?3, r.id, c.site_id, ?4, ?5, 'draft', ?6, ?6
             ${names.map((_, i) => `, ?${i + 8}`).join('')}
           FROM courses c JOIN course_runs r
             ON r.course_id = c.id AND r.is_default = 1
           WHERE c.id = ?7 AND ${theirs}`
        )
        .bind(
          workspaceId,
          id,
          offerId,
          input.kind,
          position,
          now(),
          mine.courseId,
          ...Object.values(values)
        )
        .run();
      return meta.changes ? { ok: true, id } : refused('gone');
    },

    async savePrice(
      priceId: string,
      changes: PriceChanges
    ): Promise<{ ok: true } | Refused> {
      const { problems, values } = priceValues(changes);
      if (problems.length) return refused('bad-value', problems);
      if (!(await price(priceId))) return refused('gone');
      if (Object.keys(values).length)
        await db
          .prepare(
            `UPDATE course_prices SET updated_at = ?2, ${sets(values, 3)}
             WHERE id = ?1`
          )
          .bind(priceId, now(), ...Object.values(values))
          .run();
      return { ok: true };
    },

    /**
     * Ties a price to what Buildbase sells. `taken`: that variant is
     * another price's. `on-sale`: people are buying by the one it has.
     */
    async linkPrice(
      priceId: string,
      { itemId, variantId }: { itemId: string; variantId: string }
    ): Promise<{ ok: true } | Refused<Refusal | 'taken' | 'on-sale'>> {
      const good = (id: string) => /^[A-Za-z0-9_-]{1,64}$/.test(id);
      if (!good(itemId) || !good(variantId))
        return refused('bad-value', [{ at: 'variantId', what: 'bad-value' }]);
      const mine = await price(priceId);
      if (!mine) return refused('gone');
      if (mine.itemId === itemId && mine.variantId === variantId)
        return { ok: true };
      if (mine.state === 'on_sale') return refused('on-sale');
      try {
        const { meta } = await db
          .prepare(
            `UPDATE course_prices SET item_id = ?2, variant_id = ?3, updated_at = ?4
             WHERE id = ?1 AND state <> 'on_sale'`
          )
          .bind(priceId, itemId, variantId, now())
          .run();
        return meta.changes ? { ok: true } : refused('on-sale');
      } catch (error) {
        if (stoppedAsTaken(error)) return refused('taken');
        throw error;
      }
    },

    /** Puts a price on sale once Buildbase has it and its tier is on sale. */
    async setPriceState(
      priceId: string,
      to: SaleState
    ): Promise<
      { ok: true } | Refused<Refusal | 'not-linked' | 'offer-not-on-sale'>
    > {
      const mine = await price(priceId);
      if (!mine) return refused('gone');
      if (to === 'on_sale') {
        if (
          mine.kind === 'unknown' ||
          mine.access?.t === 'unknown' ||
          mine.who.t === 'unknown'
        )
          return refused('bad-value', [{ at: 'kind', what: 'not-yet' }]);
        if (!mine.itemId || !mine.variantId) return refused('not-linked');
      }
      // Asked in the same step: the tier may be closing right now.
      const { meta } = await db
        .prepare(
          `UPDATE course_prices SET state = ?2, updated_at = ?3 WHERE id = ?1
           AND (?2 <> 'on_sale' OR (variant_id IS NOT NULL AND EXISTS (
             SELECT 1 FROM course_offers o
             WHERE o.id = course_prices.offer_id AND o.state = 'on_sale')))`
        )
        .bind(priceId, to, now())
        .run();
      return meta.changes ? { ok: true } : refused('offer-not-on-sale');
    },

    /** The groups of a course: one open run, until dated groups come. */
    async runs(courseId: string): Promise<Run[]> {
      const { results } = await db
        .prepare(
          `SELECT ${RUN_COLUMNS} FROM course_runs r
           JOIN courses c ON c.id = r.course_id
           WHERE r.course_id = ?2 AND ${theirs}
           ORDER BY r.is_default DESC, r.starts_at, r.id`
        )
        .bind(workspaceId, courseId)
        .all<RunRow>();
      return results.map(toRun);
    },

    /** How many can be in a group at once, whatever they paid. */
    async savePlaces(
      runId: string,
      places: number | null
    ): Promise<{ ok: true } | Refused> {
      if (!goodPlaces(places))
        return refused('bad-value', [{ at: 'places', what: 'bad-value' }]);
      const { meta } = await db
        .prepare(
          `UPDATE course_runs SET places = ?3 WHERE id = ?2 AND EXISTS (
             SELECT 1 FROM courses c
             WHERE c.id = course_runs.course_id AND ${theirs})`
        )
        .bind(workspaceId, runId, places)
        .run();
      return meta.changes ? { ok: true } : refused('gone');
    },

    async certificates(courseId: string): Promise<CertificateKind[]> {
      const { results } = await db
        .prepare(
          `SELECT ${CERTIFICATE_COLUMNS} FROM course_certificates k
           JOIN courses c ON c.id = k.course_id
           WHERE k.course_id = ?2 AND ${theirs} ORDER BY k.position, k.id`
        )
        .bind(workspaceId, courseId)
        .all<CertificateRow>();
      return results.map(toCertificate);
    },

    /** A new kind of certificate, off until `setCertificateState`. */
    async addCertificate(
      courseId: string,
      input: CertificateChanges & { name: string }
    ): Promise<{ ok: true; id: string } | Refused<Refusal | 'too-many'>> {
      const live = await liveOf(courseId);
      if (!live) return refused('gone');
      const { problems, values } = await certificateValues(live, {
        needs: [],
        design: {},
        ...input,
      });
      if (problems.length) return refused('bad-value', problems);
      const { count, position } = await endOf(
        'course_certificates',
        'course_id',
        courseId
      );
      if (count >= CERTIFICATES_MAX) return refused('too-many');
      const id = newId();
      await db.batch([
        db
          .prepare(
            `INSERT INTO course_certificates (id, course_id, position, name,
               needs_json, design_json, state, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, 'off', ?7, ?7)`
          )
          .bind(
            id,
            courseId,
            position,
            values.name,
            values.needs_json,
            values.design_json,
            now()
          ),
        ...logoUse(id, input.design),
      ]);
      return { ok: true, id };
    },

    /** Saves a kind of certificate. Those given out stay as they were. */
    async saveCertificate(
      id: string,
      changes: CertificateChanges,
      designRev: number
    ): Promise<{ ok: true; designRev: number } | Refused> {
      const mine = await certificate(id);
      const live = mine && (await liveOf(mine.courseId));
      if (!mine || !live) return refused('gone');
      const { problems, values } = await certificateValues(live, changes);
      if (problems.length) return refused('bad-value', problems);
      try {
        await db.batch([
          onlyIf(
            db,
            `EXISTS (SELECT 1 FROM course_certificates
              WHERE id = ?1 AND design_rev = ?2)`
          ).bind(id, designRev),
          db
            .prepare(
              `UPDATE course_certificates SET design_rev = design_rev + 1,
                 updated_at = ?2 ${Object.keys(values)
                   .map((name, i) => `, ${name} = ?${i + 3}`)
                   .join('')} WHERE id = ?1`
            )
            .bind(id, now(), ...Object.values(values)),
          ...logoUse(id, changes.design),
          keepLogo(id),
        ]);
        return { ok: true, designRev: designRev + 1 };
      } catch (error) {
        if (stoppedAsChanged(error)) return refused('changed');
        throw error;
      }
    },

    /** Starts or stops giving a kind out. */
    async setCertificateState(
      id: string,
      to: CertificateKind['state']
    ): Promise<{ ok: true } | Refused> {
      if (!(await certificate(id))) return refused('gone');
      await db.batch([
        db
          .prepare(
            `UPDATE course_certificates SET state = ?2, updated_at = ?3
             WHERE id = ?1`
          )
          .bind(id, to, now()),
        keepLogo(id),
      ]);
      return { ok: true };
    },
  };
}

export type SaleStore = ReturnType<typeof saleStore>;

function priceValues(changes: PriceChanges) {
  const problems: Problem[] = [];
  const values: Values = {};
  if (changes.name !== undefined) {
    const name = changes.name?.trim() || null;
    if (name && name.length > 60)
      problems.push({ at: 'name', what: 'too-long' });
    values.name = name;
  }
  if (changes.access !== undefined) {
    const read = changes.access && checkAccessTerm(changes.access);
    if (read && !read.ok) problems.push(...inField('access', read.problems));
    values.access_json = read?.ok ? toStored(read.value) : null;
  }
  if (changes.who) {
    const read = checkWho(changes.who);
    if (!read.ok) problems.push(...inField('who', read.problems));
    values.who_json = read.ok ? toStored(read.value) : null;
  }
  return { problems, values };
}
