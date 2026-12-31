/*
 * What a learner's page, the player and Buildbase's messages read of a
 * course: only what was published, and the tiers as they are now. Not held
 * to a workspace, since nobody of its team is asking. So the caller first
 * settles who is asking and what they may open (./access.ts), and sends
 * nothing of a lesson before that.
 */
import type { D1Database } from '@cloudflare/workers-types';
import type { CourseNow, Way } from './access.ts';
import {
  type Course,
  COURSE_COLUMNS,
  type Release,
  RELEASE_COLUMNS,
  toCourse,
  toRelease,
} from './content-store.ts';
import {
  type Media,
  MEDIA_COLUMNS,
  toMedia,
  type Track,
  tracksOf,
} from './media-store.ts';
import type { Held } from './opens.ts';
import {
  CERTIFICATE_COLUMNS,
  type CertificateKind,
  type Offer,
  OFFER_COLUMNS,
  type Price,
  PRICE_COLUMNS,
  type Run,
  RUN_COLUMNS,
  toCertificate,
  toOffer,
  toPrice,
  toRun,
} from './sale-store.ts';
import { type Body, type Opens, readBody } from './words.ts';

export interface LiveCourse {
  course: Course;
  /** What learners see; null before the first Publish. */
  release: Release | null;
  /** Every tier, closed ones too: people still have those. */
  offers: Offer[];
  run: Run | null;
  certificates: CertificateKind[];
}

/** One lesson as it was published. */
export interface ItemVersion {
  id: string;
  itemId: string;
  courseId: string;
  number: number;
  title: string;
  body: Body & { readable: boolean };
  language: string;
  seconds: number | null;
}

/** A course as `courseShut` and `courseOpen` ask for it. */
export const courseNow = (course: Course): CourseNow => ({
  state: course.state,
  endsOn: course.endsOn,
  timezone: course.timezone,
  publishedReleaseId: course.publishedReleaseId,
  deletedAt: course.deletedAt,
});

/**
 * What each way in opens, read from the tier as it is now. Access given
 * without a tier (by hand, to the whole course) opens what it was given; one
 * whose tier can't be found opens nothing.
 */
export const heldBy = (
  ways: readonly (Way & { opens: Opens })[],
  offers: readonly Offer[]
): Held[] =>
  ways.flatMap((way) => {
    if (way.offerId === null)
      return [{ opens: way.opens, oldBuyers: [], boughtAt: way.startsAt }];
    const offer = offers.find((one) => one.id === way.offerId);
    return offer
      ? [
          {
            opens: offer.opens,
            oldBuyers: offer.oldBuyers,
            boughtAt: way.startsAt,
          },
        ]
      : [];
  });

export function courseReader(db: D1Database) {
  return {
    /** All a learner's pages need of a course, at one moment. */
    async live(courseId: string): Promise<LiveCourse | null> {
      const [courses, releases, offers, runs, certificates] = await db.batch([
        db
          .prepare(`SELECT ${COURSE_COLUMNS} FROM courses c WHERE c.id = ?1`)
          .bind(courseId),
        db
          .prepare(
            `SELECT ${RELEASE_COLUMNS} FROM courses c
             JOIN course_releases r ON r.id = c.published_release_id
             WHERE c.id = ?1`
          )
          .bind(courseId),
        db
          .prepare(
            `SELECT ${OFFER_COLUMNS} FROM course_offers o
             WHERE o.course_id = ?1 ORDER BY o.position, o.id`
          )
          .bind(courseId),
        db
          .prepare(
            `SELECT ${RUN_COLUMNS} FROM course_runs r
             WHERE r.course_id = ?1 AND r.is_default = 1`
          )
          .bind(courseId),
        db
          .prepare(
            `SELECT ${CERTIFICATE_COLUMNS} FROM course_certificates k
             WHERE k.course_id = ?1 ORDER BY k.position, k.id`
          )
          .bind(courseId),
      ]);
      const row = <T>(result: { results: unknown[] }) =>
        result.results[0] as T | undefined;
      const course = row<Parameters<typeof toCourse>[0]>(courses);
      if (!course) return null;
      const release = row<Parameters<typeof toRelease>[0]>(releases);
      const run = row<Parameters<typeof toRun>[0]>(runs);
      return {
        course: toCourse(course),
        release: release ? toRelease(release) : null,
        offers: (offers.results as Parameters<typeof toOffer>[0][]).map(
          toOffer
        ),
        run: run ? toRun(run) : null,
        certificates: (
          certificates.results as Parameters<typeof toCertificate>[0][]
        ).map(toCertificate),
      };
    },

    /** An older release: what a finish or a certificate was counted from. */
    async release(releaseId: string): Promise<Release | null> {
      const row = await db
        .prepare(
          `SELECT ${RELEASE_COLUMNS} FROM course_releases r WHERE r.id = ?1`
        )
        .bind(releaseId)
        .first<Parameters<typeof toRelease>[0]>();
      return row && toRelease(row);
    },

    /** A published lesson's text, by the version a release names. */
    async version(versionId: string): Promise<ItemVersion | null> {
      const row = await db
        .prepare(
          `SELECT v.id, v.item_id AS itemId, i.course_id AS courseId,
             v.version_num AS number, v.title, v.body_json AS body,
             v.language, v.seconds
           FROM course_item_versions v JOIN course_items i ON i.id = v.item_id
           WHERE v.id = ?1`
        )
        .bind(versionId)
        .first<Omit<ItemVersion, 'body'> & { body: string }>();
      return row && { ...row, body: readBody(row.body) };
    },

    /** The files a published lesson shows, with their captions. */
    async mediaOf(
      versionId: string
    ): Promise<(Media & { blockId: string; tracks: Track[] })[]> {
      const { results } = await db
        .prepare(
          `SELECT ${MEDIA_COLUMNS}, u.block_id AS blockId
           FROM course_media_uses u
           JOIN course_media m ON m.id = u.media_id
           WHERE u.used_by = 'item' AND u.version_id = ?1
             AND u.version_id <> ''`
        )
        .bind(versionId)
        .all<Parameters<typeof toMedia>[0] & { blockId: string }>();
      const tracks = await tracksOf(
        db,
        results.map((one) => one.id)
      );
      return results.map((row) => ({
        ...toMedia(row),
        blockId: row.blockId,
        tracks: tracks.filter((track) => track.mediaId === row.id),
      }));
    },

    /** What a purchase bought, by Buildbase's ids: more than one for a membership. */
    async sold(
      itemId: string,
      variantId: string
    ): Promise<{ price: Price; siteId: string; sellerId: string }[]> {
      const { results } = await db
        .prepare(
          `SELECT ${PRICE_COLUMNS}, c.site_id AS siteId, c.seller_id AS sellerId
           FROM course_prices p JOIN courses c ON c.id = p.course_id
           WHERE p.item_id = ?1 AND p.variant_id = ?2`
        )
        .bind(itemId, variantId)
        .all<
          Parameters<typeof toPrice>[0] & { siteId: string; sellerId: string }
        >();
      return results.map(({ siteId, sellerId, ...row }) => ({
        price: toPrice(row),
        siteId,
        sellerId,
      }));
    },

    /** What can be bought of a course now, by tier. */
    async onSale(
      courseId: string
    ): Promise<{ offer: Offer; prices: Price[] }[]> {
      const [offers, prices] = await db.batch([
        db
          .prepare(
            `SELECT ${OFFER_COLUMNS} FROM course_offers o
             JOIN courses c ON c.id = o.course_id
             WHERE o.course_id = ?1 AND o.state = 'on_sale'
               AND c.state = 'published' AND c.deleted_at IS NULL
             ORDER BY o.position, o.id`
          )
          .bind(courseId),
        db
          .prepare(
            `SELECT ${PRICE_COLUMNS} FROM course_prices p
             WHERE p.course_id = ?1 AND p.state = 'on_sale'
             ORDER BY p.position, p.id`
          )
          .bind(courseId),
      ]);
      const all = (prices.results as Parameters<typeof toPrice>[0][])
        .map(toPrice)
        // A price of a later release can't be shown here, so it isn't sold.
        .filter(
          (one) =>
            one.kind !== 'unknown' &&
            one.access?.t !== 'unknown' &&
            one.who.t !== 'unknown'
        );
      return (offers.results as Parameters<typeof toOffer>[0][])
        .map(toOffer)
        .map((offer) => ({
          offer,
          prices: all.filter((one) => one.offerId === offer.id),
        }))
        .filter((one) => one.prices.length > 0);
    },
  };
}
export type CourseReader = ReturnType<typeof courseReader>;
