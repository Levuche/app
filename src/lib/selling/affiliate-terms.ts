/**
 * The terms for page owners' own affiliate programs (app#1018), and who
 * agreed to them:
 *
 * - A page's owner agrees with the Seller terms, which have a section on it
 *   from the version marked `affiliates` (decisions.ts). Until the page
 *   agreed to such a version, Selling > Affiliates makes no program.
 * - A fan agrees to their own terms, on the join page, before joining.
 *
 * Both fail closed: while no version is published there's nothing to agree
 * to, so nothing opens, even with OWNER_AFFILIATES on. Plain functions and
 * SQL, so node's test runner loads them.
 */
import type { D1Database } from '@cloudflare/workers-types';
import type { KeepTexts } from '../text-archive.ts';
import type { Acceptance, AgreementVersion } from './current.ts';
import { type SellerTermsVersion, termsVersionProblems } from './decisions.ts';
import { isProgramId } from './owner-affiliates.ts';
import { personOnly, type RecordActor } from './records.ts';
import type { ShownTerms } from './seller-terms-text.ts';

/** The fans' terms: levuche.com's page and the Buildbase doc's name. */
export const FAN_TERMS_SLUG = 'page-affiliate-terms';

/** Where the doc is kept in Buildbase's Docs. */
export const FAN_TERMS_DOC_PATH = `legal/${FAN_TERMS_SLUG}`;

/**
 * The versions published, each with its text's hash, as
 * SELLER_TERMS_VERSIONS. None yet: a version is a row here once its doc is
 * published, and until then nobody can join a page owner's program.
 */
export const FAN_TERMS_VERSIONS: readonly AgreementVersion[] = [];

/**
 * The fans' terms in effect for this deploy, or, in a test build, the JSON
 * list in its `FAN_TERMS_VERSIONS` setting. Throws when the list has a
 * problem, so the join page offers nothing.
 */
export function fanTermsVersions(
  env: Readonly<Record<string, string | undefined>>
): readonly AgreementVersion[] {
  const list: unknown = env.FAN_TERMS_VERSIONS
    ? JSON.parse(env.FAN_TERMS_VERSIONS)
    : FAN_TERMS_VERSIONS;
  // The same rules as the Seller terms, without their fee and their notice.
  const problems = termsVersionProblems(
    Array.isArray(list)
      ? list.map((one: Partial<AgreementVersion> | null) => ({
          ...one,
          announcedAt: one?.effectiveAt,
          changes: [],
        }))
      : list
  );
  if (problems.length)
    throw new Error(`Fan terms versions: ${problems.join('; ')}`);
  return list as readonly AgreementVersion[];
}

const agreedTo = (
  acceptances: readonly Acceptance[],
  version: AgreementVersion
) =>
  acceptances.some(
    (one) =>
      one.version === version.version && one.textHash === version.textHash
  );

/**
 * Whether a page may run its own programs: `agreed` once its owner agreed
 * to a Seller terms version with the section on them, `to-agree` while such
 * a version waits for them, and `not-published` while there is none.
 */
export function ownerAffiliateTerms(
  acceptances: readonly Acceptance[],
  versions: readonly SellerTermsVersion[],
  now: Date = new Date()
): 'agreed' | 'to-agree' | 'not-published' {
  const at = now.toISOString();
  const covering = versions.filter(
    (one) => one.affiliates && one.announcedAt <= at
  );
  if (covering.some((one) => agreedTo(acceptances, one))) return 'agreed';
  return covering.length ? 'to-agree' : 'not-published';
}

/** What a fan's Agree form sends back: what it showed. */
export interface FanAgreeGiven {
  ticked: boolean;
  version: string;
  textHash: string;
}

export type FanAgreeOutcome = 'agreed' | 'not-ticked' | 'changed' | 'failed';

/** The fans' side of the records. */
export function fanAgreements(db: D1Database) {
  return {
    /** Whether this person agreed for this program, to a version published. */
    async agreed(
      userId: string,
      programId: string,
      versions: readonly AgreementVersion[]
    ): Promise<boolean> {
      const { results } = await db
        .prepare(
          `SELECT version, text_hash AS textHash FROM fan_agreements
           WHERE user_id = ?1 AND program_id = ?2`
        )
        .bind(userId, programId)
        .all<Acceptance>();
      return versions.some((one) => agreedTo(results, one));
    },

    /**
     * Records Agree when the terms, read again now, are still what the page
     * showed, once their text is in the terms archive (#1550). Throws
     * AgentRefused (403) for an agent.
     */
    async agree({
      actor,
      programId,
      given,
      shown,
      country,
      keep,
    }: {
      actor: RecordActor;
      programId: string;
      given: FanAgreeGiven;
      /** The fans' terms, read again on the server. */
      shown: () => Promise<ShownTerms>;
      country: string | null;
      /** Keeps the text agreed to in the terms archive (keepTexts). */
      keep: KeepTexts;
    }): Promise<FanAgreeOutcome> {
      personOnly(actor);
      if (!isProgramId(programId)) return 'failed';
      if (!given.ticked) return 'not-ticked';
      const terms = await shown();
      if (
        terms.state !== 'ready' ||
        terms.version !== given.version ||
        terms.textHash !== given.textHash
      )
        return 'changed';
      const kept = await keep([
        {
          kind: 'legal',
          slug: FAN_TERMS_SLUG,
          version: terms.version,
          text: terms.body,
          hash: terms.textHash,
        },
      ]);
      if (!kept) return 'failed';
      const { meta } = await db
        .prepare(
          `INSERT INTO fan_agreements
           (id, user_id, program_id, doc_slug, version, text_hash, country)
           VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)`
        )
        .bind(
          crypto.randomUUID(),
          actor.userId,
          programId,
          FAN_TERMS_SLUG,
          terms.version,
          terms.textHash,
          country && /^[A-Z]{2}$/.test(country) ? country : null
        )
        .run();
      return meta.changes > 0 ? 'agreed' : 'failed';
    },
  };
}
