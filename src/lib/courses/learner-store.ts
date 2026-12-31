/*
 * Who a learner is (docs/COURSES.md, "Who is this?"). One record for one
 * person at one seller, found by a Buildbase order, a Buildbase account or a
 * proved email. Anyone can type someone else's email at a checkout, so a
 * purchase gets a learner of its own, known by its order only, until that
 * person proves the email or signs in; then the two are joined.
 */
import type {
  D1Database,
  D1PreparedStatement,
} from '@cloudflare/workers-types';
import { newId } from './ids.ts';
import type { EmailKey } from './keys.ts';
import { onlyIf, stoppedAsChanged, stoppedAsTaken } from './store-parts.ts';
import { joinBits, secondsIn } from './watched.ts';

export interface Learner {
  id: string;
  sellerId: string;
  language: string | null;
  timezone: string | null;
  remindersOffAt: string | null;
  createdAt: string;
}

/** What someone has proved: a sign-in, or a link opened in their inbox. */
export interface Proof {
  /** The email's hash, by every secret there is (emailKeys in ./keys.ts). */
  email?: readonly EmailKey[];
  /** Their Buildbase account. */
  userId?: string;
  /** Every order Buildbase has for that email or account. */
  orders?: readonly string[];
}

const LEARNER_COLUMNS = `l.id, l.seller_id AS sellerId, l.language, l.timezone,
  l.reminders_off_at AS remindersOffAt, l.created_at AS createdAt`;

/** Times the films of two passes are read again when a player saved between. */
const TRIES = 5;

export function learnerStore(
  learning: D1Database,
  sellerId: string,
  clock: () => Date = () => new Date()
) {
  const now = () => clock().toISOString();

  async function learner(learnerId: string): Promise<Learner | null> {
    return learning
      .prepare(
        `SELECT ${LEARNER_COLUMNS} FROM learners l
         WHERE l.id = ?1 AND l.seller_id = ?2 AND l.merged_into IS NULL`
      )
      .bind(learnerId, sellerId)
      .first<Learner>();
  }

  /** Which learner each of these identities is, the proved ones or all. */
  async function known(
    wanted: readonly { kind: string; value: string }[],
    provedOnly = false
  ) {
    const { results } = await learning
      .prepare(
        `SELECT i.kind, i.value_key AS value, i.learner_id AS learnerId
         FROM json_each(?2) j JOIN learner_identities i
           ON i.seller_id = ?1 AND i.kind = j.value ->> 'kind'
           AND i.value_key = j.value ->> 'value'
         WHERE ?3 = 0 OR i.verified_at IS NOT NULL
         ORDER BY j.key`
      )
      .bind(sellerId, JSON.stringify(wanted), provedOnly ? 1 : 0)
      .all<{ kind: string; value: string; learnerId: string }>();
    return results;
  }

  const newLearner = (id: string) =>
    learning
      .prepare(
        'INSERT INTO learners (id, seller_id, created_at) VALUES (?1, ?2, ?3)'
      )
      .bind(id, sellerId, now());

  /** The learner with one identity, made with it when there is none. */
  async function findOrMake(
    all: readonly { kind: 'order' | 'email'; value: string }[],
    version: number | null = null
  ): Promise<string> {
    const found = (await known(all))[0];
    if (found) return found.learnerId;
    const id = newId();
    try {
      await learning.batch([
        newLearner(id),
        learning
          .prepare(
            `INSERT INTO learner_identities (seller_id, kind, value_key, learner_id, key_version, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)`
          )
          .bind(sellerId, all[0].kind, all[0].value, id, version, now()),
      ]);
      return id;
    } catch (error) {
      // Two messages about one order at once: the first one's learner.
      const first = stoppedAsTaken(error) && (await known(all))[0];
      if (first) return first.learnerId;
      throw error;
    }
  }

  /** Joins `other` into `keep`, whole or not at all. */
  async function join(keep: string, other: string): Promise<void> {
    if (keep === other) return;
    for (let left = TRIES; ; left--) {
      try {
        await learning.batch(
          await joining(learning, sellerId, keep, other, now())
        );
        return;
      } catch (error) {
        // A player saved while the films were read: read them again.
        if (left > 1 && stoppedAsChanged(error)) continue;
        throw error;
      }
    }
  }

  return {
    learner,
    join,

    /**
     * The learner of a purchase: its own, known by its order alone. The
     * email typed at the checkout is never looked up.
     */
    forOrder: (orderId: string): Promise<string> =>
      findOrMake([{ kind: 'order', value: orderId }]),

    /**
     * Whom the creator lets in by hand, by the email they were told. Not
     * proved yet, so it opens nothing by itself: `prove` finds it once that
     * inbox was opened. Never for an email typed at a checkout, where it's
     * the buyer who gets in (forOrder).
     */
    async forInvite(email: readonly EmailKey[]): Promise<string> {
      if (!email.length) throw new Error('No email to invite');
      return findOrMake(
        email.map(({ value }) => ({ kind: 'email', value })),
        email[0].version
      );
    },

    /**
     * Who the link from the payment page or the receipt opens. `sign-in`
     * once that learner has proved who they are: from then on the link alone
     * isn't enough, or whoever paid with someone's email would walk into
     * their record.
     */
    async byOrderLink(
      orderId: string
    ): Promise<{ learnerId: string } | 'sign-in' | null> {
      const row = await learning
        .prepare(
          `SELECT i.learner_id AS learnerId, EXISTS (
             SELECT 1 FROM learner_identities p
             WHERE p.learner_id = i.learner_id AND p.kind IN ('email', 'user')
               AND p.verified_at IS NOT NULL) AS proved
           FROM learner_identities i
           WHERE i.seller_id = ?1 AND i.kind = 'order' AND i.value_key = ?2`
        )
        .bind(sellerId, orderId)
        .first<{ learnerId: string; proved: 0 | 1 }>();
      if (!row) return null;
      return row.proved ? 'sign-in' : { learnerId: row.learnerId };
    },

    /** The learner with a proved email or account, or null. Makes nobody. */
    async byProof(
      proof: Pick<Proof, 'email' | 'userId'>
    ): Promise<string | null> {
      const found = await known(identitiesOf(proof), true);
      return found[0]?.learnerId ?? null;
    },

    /**
     * Someone proved who they are. Every learner that is them becomes one,
     * and it's answered; one is made when there was none. A learner that has
     * proved to be someone else is left apart.
     */
    async prove(proof: Proof): Promise<string> {
      const given = identitiesOf(proof);
      if (!given.length) throw new Error('Nothing was proved');
      const orders = (proof.orders ?? []).map((value) => ({
        kind: 'order',
        value,
      }));
      const proved = await known(given, true);
      const bought = await known(orders);
      // Someone let them in by this email, and now it's proved.
      const invited = await known(given);
      const all = [
        ...new Set(
          [...proved, ...bought, ...invited].map((one) => one.learnerId)
        ),
      ];
      const { results: elsewhere } = await learning
        .prepare(
          `SELECT DISTINCT i.learner_id AS learnerId FROM learner_identities i
           WHERE i.learner_id IN (SELECT value FROM json_each(?1))
             AND i.kind IN ('email', 'user') AND i.verified_at IS NOT NULL
             AND NOT EXISTS (SELECT 1 FROM json_each(?2) j
               WHERE j.value ->> 'kind' = i.kind
                 AND j.value ->> 'value' = i.value_key)`
        )
        .bind(JSON.stringify(all), JSON.stringify(given))
        .all<{ learnerId: string }>();
      const others = new Set(elsewhere.map((one) => one.learnerId));
      const direct = proved.map((one) => one.learnerId);
      // Found by what was proved: it's them, whatever else they proved.
      const mine = all.filter((id) => direct.includes(id) || !others.has(id));
      const keep = mine[0] ?? newId();
      const written = [
        ...(proof.email?.[0]
          ? [
              {
                kind: 'email',
                value: proof.email[0].value,
                version: proof.email[0].version,
              },
            ]
          : []),
        ...(proof.userId
          ? [{ kind: 'user', value: proof.userId, version: null }]
          : []),
      ];
      const at = now();
      await learning.batch([
        ...(mine.length ? [] : [newLearner(keep)]),
        ...written.map((one) =>
          learning
            .prepare(
              `INSERT INTO learner_identities (seller_id, kind, value_key, learner_id, key_version, verified_at, created_at)
               VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)
               ON CONFLICT (seller_id, kind, value_key) DO UPDATE SET
                 learner_id = excluded.learner_id, verified_at = excluded.verified_at
               WHERE learner_identities.verified_at IS NULL`
            )
            .bind(sellerId, one.kind, one.value, keep, one.version, at)
        ),
      ]);
      for (const other of mine.slice(1)) await join(keep, other);
      // Another tab may have proved the same a moment sooner, and its
      // learner is the one that stands.
      const stands = (await known(given, true))[0]?.learnerId ?? keep;
      if (stands !== keep && !mine.length) await join(stands, keep);
      return stands;
    },

    /** For dates in emails, and lessons that open at an hour. */
    async setPlace(
      learnerId: string,
      { language, timezone }: { language?: string; timezone?: string }
    ): Promise<void> {
      await learning
        .prepare(
          `UPDATE learners SET language = coalesce(?3, language),
             timezone = coalesce(?4, timezone)
           WHERE id = ?1 AND seller_id = ?2`
        )
        .bind(learnerId, sellerId, language ?? null, timezone ?? null)
        .run();
    },

    /** No more lesson reminders, or again. What they bought still tells them. */
    async setReminders(learnerId: string, on: boolean): Promise<void> {
      await learning
        .prepare(
          `UPDATE learners SET reminders_off_at = CASE WHEN ?3 THEN NULL
             ELSE coalesce(reminders_off_at, ?4) END
           WHERE id = ?1 AND seller_id = ?2`
        )
        .bind(learnerId, sellerId, on ? 1 : 0, now())
        .run();
    },
  };
}
export type LearnerStore = ReturnType<typeof learnerStore>;

const identitiesOf = ({ email, userId }: Pick<Proof, 'email' | 'userId'>) => [
  ...(userId ? [{ kind: 'user', value: userId }] : []),
  ...(email ?? []).map(({ value }) => ({ kind: 'email', value })),
];

interface Pass {
  id: string;
  learnerId: string;
  runId: string;
  passNo: number;
  isCurrent: 0 | 1;
}
interface Film {
  enrolmentId: string;
  itemId: string;
  mediaId: string;
  position: number;
  blocks: number[] | ArrayBuffer | null;
  /** The same as text, to see whether they changed since. */
  hex: string;
  updatedAt: string;
}

/** The one batch that makes two learners one. Reads first, writes nothing. */
async function joining(
  learning: D1Database,
  sellerId: string,
  keep: string,
  other: string,
  at: string
): Promise<D1PreparedStatement[]> {
  const pair = JSON.stringify([keep, other]);
  const theirPasses = `(SELECT id FROM enrolments
    WHERE learner_id IN (SELECT value FROM json_each(?1)))`;
  const [passes, films] = await learning.batch([
    learning
      .prepare(
        `SELECT id, learner_id AS learnerId, run_id AS runId, pass_no AS passNo,
           is_current AS isCurrent FROM enrolments
         WHERE learner_id IN (SELECT value FROM json_each(?1))
         ORDER BY pass_no`
      )
      .bind(pair),
    learning
      .prepare(
        `SELECT enrolment_id AS enrolmentId, item_id AS itemId,
           media_id AS mediaId, position_seconds AS position,
           watched_blocks AS blocks, hex(watched_blocks) AS "hex",
           updated_at AS updatedAt
         FROM play_progress WHERE enrolment_id IN ${theirPasses}`
      )
      .bind(pair),
  ]);
  const all = passes.results as unknown as Pass[];
  const watched = films.results as unknown as Film[];
  const statements: D1PreparedStatement[] = [
    // Neither was joined meanwhile, and no film was saved since it was read:
    // their bits are put together here, not in the database. The time alone
    // doesn't tell: an older save that arrives late leaves it as it was.
    onlyIf(
      learning,
      `(SELECT count(*) FROM learners WHERE merged_into IS NULL
         AND seller_id = ?3 AND id IN (SELECT value FROM json_each(?1))) = 2
       AND (SELECT count(*) FROM play_progress
         WHERE enrolment_id IN ${theirPasses}) = json_array_length(?2)
       AND NOT EXISTS (SELECT 1 FROM json_each(?2) j
         WHERE NOT EXISTS (SELECT 1 FROM play_progress p
           WHERE p.enrolment_id = j.value ->> 0 AND p.item_id = j.value ->> 1
             AND p.media_id = j.value ->> 2 AND p.updated_at = j.value ->> 3
             AND hex(p.watched_blocks) = j.value ->> 4))`
    ).bind(
      pair,
      JSON.stringify(
        watched.map((one) => [
          one.enrolmentId,
          one.itemId,
          one.mediaId,
          one.updatedAt,
          one.hex,
        ])
      ),
      sellerId
    ),
  ];
  const run = (
    sql: string,
    ...values: (string | number | null | Uint8Array)[]
  ) => statements.push(learning.prepare(sql).bind(...values));

  const last = new Map<string, number>();
  for (const one of all)
    if (one.learnerId === keep)
      last.set(one.runId, Math.max(last.get(one.runId) ?? 0, one.passNo));
  for (const old of all.filter((one) => one.learnerId === other)) {
    const into = all.find(
      (one) =>
        one.learnerId === keep && one.runId === old.runId && one.isCurrent
    );
    const passNo = (last.get(old.runId) ?? 0) + 1;
    last.set(old.runId, passNo);
    if (!into || !old.isCurrent) {
      run(
        'UPDATE enrolments SET learner_id = ?2, pass_no = ?3 WHERE id = ?1',
        old.id,
        keep,
        passNo
      );
      continue;
    }
    joinPasses(run, into.id, old.id, watched, at);
    run(
      `UPDATE enrolments SET learner_id = ?2, pass_no = ?3, is_current = 0,
         merged_into = ?4 WHERE id = ?1`,
      old.id,
      keep,
      passNo,
      into.id
    );
  }
  run(
    'UPDATE course_access SET learner_id = ?1 WHERE learner_id = ?2',
    keep,
    other
  );
  run(
    'UPDATE learner_identities SET learner_id = ?1 WHERE learner_id = ?2',
    keep,
    other
  );
  run('UPDATE learners SET managed_by = ?1 WHERE managed_by = ?2', keep, other);
  // All that was ever joined points straight at the one that stands.
  run(
    'UPDATE learners SET merged_into = ?1 WHERE id = ?2 OR merged_into = ?2',
    keep,
    other
  );
  return statements;
}

/** Puts one pass's work into another. The other's certificate stays its own. */
function joinPasses(
  run: (
    sql: string,
    ...values: (string | number | null | Uint8Array)[]
  ) => void,
  into: string,
  old: string,
  films: readonly Film[],
  at: string
) {
  // The first day it was done, the better result.
  run(
    `INSERT INTO item_progress (enrolment_id, item_id, version_id, first_opened_at,
       active_seconds, blocks_json, done_at, done_version_id, done_how, passed,
       best_score_bp, updated_at)
     SELECT ?1, item_id, version_id, first_opened_at, active_seconds, blocks_json,
       done_at, done_version_id, done_how, passed, best_score_bp, ?3
     FROM item_progress WHERE enrolment_id = ?2
     ON CONFLICT (enrolment_id, item_id) DO UPDATE SET
       first_opened_at = min(first_opened_at, excluded.first_opened_at),
       active_seconds = active_seconds + excluded.active_seconds,
       blocks_json = coalesce(blocks_json, excluded.blocks_json),
       done_version_id = CASE WHEN done_at IS NULL OR excluded.done_at < done_at
         THEN excluded.done_version_id ELSE done_version_id END,
       done_how = CASE WHEN done_at IS NULL OR excluded.done_at < done_at
         THEN excluded.done_how ELSE done_how END,
       done_at = min(coalesce(done_at, excluded.done_at),
         coalesce(excluded.done_at, done_at)),
       passed = max(coalesce(passed, excluded.passed),
         coalesce(excluded.passed, passed)),
       best_score_bp = max(coalesce(best_score_bp, excluded.best_score_bp),
         coalesce(excluded.best_score_bp, best_score_bp)),
       updated_at = excluded.updated_at`,
    into,
    old,
    at
  );
  // Films seen in both, put together; then those only the other one saw.
  for (const film of films) {
    if (film.enrolmentId !== old) continue;
    const mine = films.find(
      (one) =>
        one.enrolmentId === into &&
        one.itemId === film.itemId &&
        one.mediaId === film.mediaId
    );
    if (!mine) continue;
    const bits = joinBits(toBits(mine.blocks), toBits(film.blocks));
    const later = film.updatedAt > mine.updatedAt ? film : mine;
    run(
      `UPDATE play_progress SET watched_blocks = ?4, watched_seconds = ?5,
         position_seconds = ?6, updated_at = ?7
       WHERE enrolment_id = ?1 AND item_id = ?2 AND media_id = ?3`,
      into,
      film.itemId,
      film.mediaId,
      bits,
      secondsIn(bits),
      later.position,
      later.updatedAt
    );
  }
  run(
    `INSERT INTO play_progress (enrolment_id, item_id, media_id,
       position_seconds, watched_seconds, watched_blocks, updated_at)
     SELECT ?1, item_id, media_id, position_seconds, watched_seconds,
       watched_blocks, updated_at FROM play_progress WHERE enrolment_id = ?2
     ON CONFLICT DO NOTHING`,
    into,
    old
  );
  // One open try at most: of two, the older is over.
  run(
    `UPDATE attempts SET state = 'abandoned' WHERE state = 'open'
       AND enrolment_id IN (?1, ?2) AND EXISTS (SELECT 1 FROM attempts b
         WHERE b.enrolment_id IN (?1, ?2) AND b.item_id = attempts.item_id
           AND b.state = 'open' AND b.enrolment_id <> attempts.enrolment_id
           AND (b.started_at, b.id) > (attempts.started_at, attempts.id))`,
    into,
    old
  );
  // Its tries go on from the highest number here. First far out of the way,
  // so no number is taken twice while the rows are written one by one.
  run(
    `UPDATE attempts SET try_no = try_no + 1000000 + coalesce(
       (SELECT max(b.try_no) FROM attempts b
         WHERE b.enrolment_id = ?1 AND b.item_id = attempts.item_id), 0)
     WHERE enrolment_id = ?2`,
    into,
    old
  );
  run(
    `UPDATE attempts SET enrolment_id = ?1, try_no = try_no - 1000000
     WHERE enrolment_id = ?2`,
    into,
    old
  );
  run(
    'UPDATE course_exceptions SET enrolment_id = ?1 WHERE enrolment_id = ?2',
    into,
    old
  );
  run(
    `UPDATE course_sends SET skipped_reason = 'joined'
     WHERE enrolment_id = ?1 AND sent_at IS NULL AND skipped_reason IS NULL`,
    old
  );
  run(
    `UPDATE play_sessions SET ended_reason = 'joined'
     WHERE enrolment_id = ?1 AND ended_reason IS NULL`,
    old
  );
  run(
    'UPDATE enrolments SET merged_into = ?1 WHERE merged_into = ?2',
    into,
    old
  );
  // Counted again at the next look: no release is its count's now.
  run(
    `UPDATE enrolments SET counted_release_id = NULL,
       clock_at = min(clock_at, o.o_clock),
       first_opened_at = min(coalesce(first_opened_at, o.o_first),
         coalesce(o.o_first, first_opened_at)),
       last_item_id = CASE WHEN coalesce(o.o_active, '') >
         coalesce(last_active_at, '') THEN o.o_item ELSE last_item_id END,
       last_active_at = max(coalesce(last_active_at, o.o_active),
         coalesce(o.o_active, last_active_at)),
       finished_release_id = CASE WHEN finished_at IS NULL
         OR o.o_finished < finished_at THEN o.o_release
         ELSE finished_release_id END,
       finished_at = min(coalesce(finished_at, o.o_finished),
         coalesce(o.o_finished, finished_at))
     FROM (SELECT clock_at AS o_clock, first_opened_at AS o_first,
       last_item_id AS o_item, last_active_at AS o_active,
       finished_release_id AS o_release, finished_at AS o_finished
       FROM enrolments WHERE id = ?2) o
     WHERE id = ?1`,
    into,
    old
  );
  run(
    `INSERT INTO learning_events (id, enrolment_id, kind, by_kind, happened_at, data_json)
     VALUES (?1, ?2, 'joined', 'system', ?3, ?4)`,
    newId(),
    into,
    at,
    JSON.stringify({ v: 1, from: old })
  );
}

/** D1 answers a BLOB as a list of numbers. */
export const toBits = (blob: number[] | ArrayBuffer | null): Uint8Array =>
  blob === null
    ? new Uint8Array(0)
    : blob instanceof ArrayBuffer
      ? new Uint8Array(blob)
      : Uint8Array.from(blob);
