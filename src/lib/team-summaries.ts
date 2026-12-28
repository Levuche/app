/*
 * Summary emails to a page's team (docs/SITES.md, "Summaries"):
 *
 *   - `edits`, each morning: what teammates changed in the draft yesterday,
 *     to everyone on the team but whoever did it;
 *   - `week`, on Mondays, and `month`, on the 1st: visits against the ones
 *     before, the links people pressed most, and good news. The owner and
 *     admins also read how many sales and answers came (docs/ROLES.md).
 *
 * Nothing goes when there's nothing to say: a page nobody visited gets no
 * week. Each person can turn each one off for a page (summary_stops).
 *
 * The sites Worker's five-minute timer makes a few pages' at a time from
 * SEND_FROM_HOUR, after the night's stats are in. Each is marked before it
 * goes (summary_runs), so a run that breaks sends nothing twice. Days are
 * UTC, as the daily totals are. Off unless TEAM_SUMMARIES is "on".
 *
 * Relative imports only, for the Worker and node's tests. Never logs a
 * person, a page's name or an address.
 */
import type { D1Database } from '@cloudflare/workers-types';
import { eventSendsOn, queueEvent } from './event-sends.ts';
import { teamMembers, type TeamMember } from './notice-recipients.ts';
import { visitsOf } from './page-stats.ts';
import { readRollups } from './page-stats-rollup.ts';
import { ROLE } from './permissions.ts';
import { sellingDb, type SellingEnv } from './selling/db.ts';
import {
  type EmailConfig,
  sendTransactionalEmail,
} from './transactional-email.ts';

export const SUMMARIES = {
  edits: 'What teammates changed, once a day',
  week: 'Your page’s week, on Mondays',
  month: 'Your page’s month, on the 1st',
} as const;
export type SummaryKind = keyof typeof SUMMARIES;
export const SUMMARY_KINDS = Object.keys(SUMMARIES) as SummaryKind[];

/** Whether these emails go out here (docs/DEPLOY.md). */
export const summariesOn = (
  value: string | undefined = process.env.TEAM_SUMMARIES
) => value?.trim().toLowerCase() === 'on';

/** The hour, UTC, from which the day's go: the stats are made at 03:00. */
export const SEND_FROM_HOUR = 7;
/** The most pages one run writes for; the next is five minutes later. */
export const PAGES_A_RUN = 15;
/** How many days late a week or a month may still go. */
const LATE_DAYS = 2;
/** The most teammates one summary goes to. */
const MAX_TOLD = 20;
const TOP_LINKS = 3;
const KEEP_RUNS_DAYS = 60;

const DAY = 86_400_000;
const dayOf = (at: number) => new Date(at).toISOString().slice(0, 10);

/** The days a summary is about: `from` up to `to`, and the start before. */
export interface Period {
  kind: SummaryKind;
  from: string;
  to: string;
  before: string;
}

/** The summaries due at `now`, by what they're about. */
export function periodsDue(now: Date): Period[] {
  if (now.getUTCHours() < SEND_FROM_HOUR) return [];
  const today = Date.parse(`${dayOf(now.getTime())}T00:00:00Z`);
  const due: Period[] = [
    {
      kind: 'edits',
      from: dayOf(today - DAY),
      to: dayOf(today),
      before: dayOf(today - 2 * DAY),
    },
  ];
  const sinceMonday = (now.getUTCDay() + 6) % 7;
  if (sinceMonday < LATE_DAYS) {
    const monday = today - sinceMonday * DAY;
    due.push({
      kind: 'week',
      from: dayOf(monday - 7 * DAY),
      to: dayOf(monday),
      before: dayOf(monday - 14 * DAY),
    });
  }
  if (now.getUTCDate() <= LATE_DAYS) {
    const first = (back: number) =>
      dayOf(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back, 1));
    due.push({ kind: 'month', from: first(1), to: first(0), before: first(2) });
  }
  return due;
}

interface PageRow {
  siteId: string;
  workspaceId: string;
  handle: string;
}

/** Pages with something to say in the period, not yet written for. */
async function pagesDue(db: D1Database, period: Period, limit: number) {
  const wanted =
    period.kind === 'edits'
      ? `s.status NOT IN ('deleted', 'paused') AND s.id IN (
           SELECT site_id FROM draft_saves WHERE via != 'refresh'
           AND saved_at >= ?2 AND saved_at < ?3)`
      : `s.status = 'live' AND s.id IN (
           SELECT site_id FROM page_stats_daily WHERE kind = 'view'
           AND dim = 'total' AND day >= ?2 AND day < ?3 AND count > 0)`;
  const { results } = await db
    .prepare(
      `SELECT s.id AS siteId, s.workspace_id AS workspaceId, h.handle
       FROM sites s JOIN handles h ON h.site_id = s.id AND h.kind = 'site'
       WHERE ${wanted} AND NOT EXISTS (
         SELECT 1 FROM summary_runs r WHERE r.site_id = s.id
         AND r.kind = ?1 AND r.period = ?2)
       ORDER BY s.id LIMIT ?4`
    )
    .bind(period.kind, period.from, period.to, limit)
    .all<PageRow>();
  return results;
}

/** Marks it as made; false when another run has it. */
async function take(db: D1Database, page: PageRow, period: Period, now: Date) {
  const { meta } = await db
    .prepare(
      `INSERT INTO summary_runs (site_id, kind, period, made_at)
       VALUES (?1, ?2, ?3, ?4) ON CONFLICT DO NOTHING`
    )
    .bind(page.siteId, period.kind, period.from, now.toISOString())
    .run();
  return meta.changes > 0;
}

/** One teammate's changes yesterday, by the kind of part. */
export interface Edits {
  userId: string;
  sections: number;
  /** "the design", "the footer": the rest, each once. */
  others: string[];
}

/** What a key of draft_saves (PART) is called, by the word before its id. */
const OTHER_PARTS: Record<string, string> = {
  order: 'the order of sections',
  layout: 'how sections are arranged',
  page: 'a page’s settings',
  pages: 'the list of pages',
  frame: 'the page layout',
  design: 'the design',
  sharing: 'how the link looks when shared',
  'tag-links': 'link tagging',
  footer: 'the footer',
  'seller-contact': 'the contact details buyers see',
  badge: 'the Levuche badge',
  'policy-links': 'the policy links',
  policy: 'a policy',
  'short-link': 'a short link',
};

async function editsOf(
  db: D1Database,
  siteId: string,
  period: Period
): Promise<Edits[]> {
  const { results } = await db
    .prepare(
      `SELECT user_id AS userId, what FROM draft_saves
       WHERE site_id = ?1 AND via != 'refresh' AND saved_at >= ?2
       AND saved_at < ?3 ORDER BY saved_at`
    )
    .bind(siteId, period.from, period.to)
    .all<{ userId: string; what: string }>();
  const people = new Map<string, Edits>();
  for (const { userId, what } of results) {
    const mine = people.get(userId) ?? { userId, sections: 0, others: [] };
    people.set(userId, mine);
    const part = what.split(':')[0];
    const words = OTHER_PARTS[part] ?? 'something else';
    if (part === 'block') mine.sections += 1;
    else if (!mine.others.includes(words)) mine.others.push(words);
  }
  return [...people.values()];
}

const listed = (words: string[]) =>
  words.length < 2
    ? words.join('')
    : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`;
const counted = (n: number, one: string, many = `${one}s`) =>
  `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;

/** The daily email's words, for someone who made none of `edits`. */
export function editsMessage(input: {
  page: string;
  edits: readonly Edits[];
  nameOf: (userId: string) => string;
  link: string;
  stopLink: string;
}) {
  const names = input.edits.map(({ userId }) => input.nameOf(userId));
  return {
    subject: `${names.length === 1 ? names[0] : counted(names.length, 'teammate')} changed ${input.page} yesterday`,
    text: [
      ...input.edits.map(
        ({ sections, others }, at) =>
          `${names[at]} changed ${listed([
            ...(sections ? [counted(sections, 'section')] : []),
            ...others,
          ])}.`
      ),
      `Visitors see changes once the page is published. Look at the draft: ${input.link}`,
      stopLine(input.stopLink),
    ].join('\n\n'),
  };
}

const stopLine = (link: string) =>
  `You get this because you’re on this page’s team. Choose your emails here: ${link}`;

/** A page's week or month, as the email and other apps get it. */
export interface Report {
  visits: number;
  before: number;
  /** The links pressed most, by their words. */
  links: { label: string; count: number }[];
  /** The most visits of any week or month before, or null with too few. */
  best: number | null;
  /** All visits ever, up to the period and with it. */
  total: { before: number; now: number };
  /** For the owner and admins alone. */
  sales: number;
  answers: number;
  firstSale: boolean;
}

/** Visits a page passes once, worth a word. */
const MILESTONES = [100, 1_000, 10_000, 100_000, 1_000_000];
/** Weeks or months a page needs before one can be its best. */
const BEST_AFTER = 4;

async function reportOf(
  env: SellingEnv,
  siteId: string,
  { from, to, before, kind }: Period
): Promise<Report> {
  const db = env.DB;
  const stats = await readRollups(db, siteId, from, to, before);
  const visits = visitsOf(stats);
  // Views less those from another page of the site, as visitsOf counts.
  const bucket =
    kind === 'week'
      ? // Whole weeks back from this one's start.
        `CAST((julianday(?2) - julianday(day) - 1) / 7 AS INTEGER)`
      : `substr(day, 1, 7)`;
  const [past, sold, answered, site] = await Promise.all([
    db
      .prepare(
        `SELECT ${bucket} AS bucket,
           SUM(CASE WHEN dim = 'total' THEN count ELSE -count END) AS n
         FROM page_stats_daily WHERE site_id = ?1 AND day < ?2
         AND kind = 'view'
         AND (dim = 'total' OR (dim = 'channel' AND value = 'internal'))
         GROUP BY 1`
      )
      .bind(siteId, from)
      .all<{ bucket: number | string; n: number }>(),
    sellingDb(env)
      .prepare(
        `SELECT COUNT(DISTINCT order_id) AS n FROM selling_events
         WHERE site_id = ?1 AND event = 'order.paid' AND event_at >= ?2
         AND event_at < ?3`
      )
      .bind(siteId, from, to)
      .first<{ n: number }>(),
    db
      .prepare(
        `SELECT COUNT(*) AS n FROM form_answers
         WHERE site_id = ?1 AND created_at >= ?2 AND created_at < ?3`
      )
      .bind(siteId, from, to)
      .first<{ n: number }>(),
    db
      .prepare('SELECT first_order_at AS first FROM sites WHERE id = ?1')
      .bind(siteId)
      .first<{ first: string | null }>(),
  ]);
  const counts = past.results.map(({ n }) => Math.max(0, n));
  const sum = counts.reduce((all, n) => all + n, 0);
  return {
    visits: visits.now,
    before: visits.before,
    links: stats.links
      .filter(({ label }) => label.trim())
      .slice(0, TOP_LINKS)
      .map(({ label, count }) => ({ label, count })),
    best: counts.length >= BEST_AFTER ? Math.max(...counts) : null,
    total: { before: sum, now: sum + visits.now },
    sales: sold?.n ?? 0,
    answers: answered?.n ?? 0,
    firstSale: Boolean(site?.first && site.first >= from && site.first < to),
  };
}

/** The good news in a report, best first; money for those who may see it. */
export function goodNews(
  report: Report,
  kind: 'week' | 'month',
  money: boolean
): string[] {
  const passed = MILESTONES.filter(
    (one) => report.total.before < one && report.total.now >= one
  ).at(-1);
  return [
    ...(money && report.firstSale ? ['You made your first sale.'] : []),
    ...(passed
      ? [`Your page passed ${passed.toLocaleString('en-US')} visits.`]
      : []),
    ...(report.best !== null && report.visits > report.best
      ? [`It was your best ${kind} yet.`]
      : []),
  ];
}

/** The weekly or monthly email's words. `money`: the owner and admins. */
export function reportMessage(input: {
  page: string;
  kind: 'week' | 'month';
  report: Report;
  money: boolean;
  link: string;
  stopLink: string;
}) {
  const { report, kind, money } = input;
  const against =
    report.visits === report.before
      ? `the same as the ${kind} before`
      : `${report.visits > report.before ? 'up' : 'down'} from ${report.before.toLocaleString('en-US')} the ${kind} before`;
  return {
    subject: `Your ${kind} on ${input.page}: ${counted(report.visits, 'visit')}`,
    text: [
      `${input.page} had ${counted(report.visits, 'visit')} last ${kind}, ${against}.`,
      ...goodNews(report, kind, money),
      ...(report.links.length
        ? [
            [
              'Pressed most:',
              ...report.links.map(
                ({ label, count }) => `${label}, ${counted(count, 'time')}`
              ),
            ].join('\n'),
          ]
        : []),
      ...(money && report.sales
        ? [`You made ${counted(report.sales, 'sale')}.`]
        : []),
      ...(money && report.answers
        ? [
            `${counted(report.answers, 'person', 'people')} answered a form, wrote to you or signed up.`,
          ]
        : []),
      `See all your stats: ${input.link}`,
      stopLine(input.stopLink),
    ].join('\n\n'),
  };
}

/** What someone chose for a page. Only with a site getSite() answered. */
export function summaryChoices(db: D1Database, siteId: string, userId: string) {
  return {
    /** The ones they get. */
    async list(): Promise<SummaryKind[]> {
      const { results } = await db
        .prepare(
          'SELECT kind FROM summary_stops WHERE site_id = ?1 AND user_id = ?2'
        )
        .bind(siteId, userId)
        .all<{ kind: SummaryKind }>();
      const off = new Set(results.map(({ kind }) => kind));
      return SUMMARY_KINDS.filter((kind) => !off.has(kind));
    },
    async save(on: readonly SummaryKind[]) {
      await db.batch(
        SUMMARY_KINDS.map((kind) =>
          on.includes(kind)
            ? db
                .prepare(
                  `DELETE FROM summary_stops
                   WHERE site_id = ?1 AND user_id = ?2 AND kind = ?3`
                )
                .bind(siteId, userId, kind)
            : db
                .prepare(
                  `INSERT INTO summary_stops (site_id, user_id, kind)
                   VALUES (?1, ?2, ?3) ON CONFLICT DO NOTHING`
                )
                .bind(siteId, userId, kind)
        )
      );
    },
  };
}

export interface SummarySettings {
  on: string | undefined;
  /** EVENT_SENDS: whether a week and a month also go to other apps. */
  events: string | undefined;
  config: EmailConfig | null;
  /** The app, without a trailing slash. */
  appUrl: string;
  /** Where a page lives, as people read it. */
  addressOf: (handle: string) => string;
  now?: Date;
  fetchFn?: typeof fetch;
}

/** Makes the summaries due, a few pages at a time. */
export async function runSummaries(
  env: SellingEnv,
  settings: SummarySettings
): Promise<{ pages: number; sent: number; failed: number }> {
  const run = { pages: 0, sent: 0, failed: 0 };
  if (!summariesOn(settings.on ?? '') || !settings.config) return run;
  const now = settings.now ?? new Date();
  for (const period of periodsDue(now)) {
    const left = PAGES_A_RUN - run.pages;
    if (left <= 0) break;
    for (const page of await pagesDue(env.DB, period, left)) {
      if (!(await take(env.DB, page, period, now))) continue;
      run.pages += 1;
      // One page that breaks never stops the next one's.
      try {
        const { sent, failed } = await write(env, settings, page, period);
        run.sent += sent;
        run.failed += failed;
      } catch (error) {
        run.failed += 1;
        console.error(
          'team-summary-failed',
          error instanceof Error ? error.name : 'unknown'
        );
      }
    }
  }
  return run;
}

async function write(
  env: SellingEnv,
  settings: SummarySettings,
  page: PageRow,
  period: Period
) {
  const db = env.DB;
  const { kind } = period;
  const done = { sent: 0, failed: 0 };
  const address = settings.addressOf(page.handle);
  const app = `${settings.appUrl.replace(/\/+$/, '')}/sites/${page.workspaceId}`;
  const stopLink = `${app}/settings?open=emails`;
  const report =
    kind === 'edits' ? null : await reportOf(env, page.siteId, period);
  // Views can all be from one page of the site to another: no visit.
  if (report && !report.visits) return done;
  if (report && eventSendsOn(settings.events ?? ''))
    await queueEvent(
      db,
      page.siteId,
      kind === 'week' ? 'report.weekly' : 'report.monthly',
      period.from,
      {
        from: period.from,
        to: dayOf(Date.parse(`${period.to}T00:00:00Z`) - DAY),
        visits: report.visits,
        visits_before: report.before,
        top_link: report.links[0]?.label ?? null,
        sales: report.sales,
        answers: report.answers,
      }
    );
  const edits = kind === 'edits' ? await editsOf(db, page.siteId, period) : [];
  const team = await teamMembers(
    settings.config!,
    page.workspaceId,
    settings.fetchFn,
    'team-summary-members'
  );
  if (!team) return { ...done, failed: 1 };
  const { results: stops } = await db
    .prepare(
      'SELECT user_id AS id FROM summary_stops WHERE site_id = ?1 AND kind = ?2'
    )
    .bind(page.siteId, kind)
    .all<{ id: string }>();
  const stopped = new Set(stops.map(({ id }) => id));
  const names = new Map(team.map((one) => [one.id, one.name]));
  const nameOf = (id: string) => names.get(id) ?? 'A former teammate';
  const message = (one: TeamMember) => {
    if (report && kind !== 'edits')
      return reportMessage({
        page: address,
        kind,
        report,
        money: one.isOwner || one.role === ROLE.admin,
        link: `${app}/stats`,
        stopLink,
      });
    const theirs = edits.filter(({ userId }) => userId !== one.id);
    return theirs.length
      ? editsMessage({
          page: address,
          edits: theirs,
          nameOf,
          link: app,
          stopLink,
        })
      : null;
  };
  for (const one of team.slice(0, MAX_TOLD)) {
    if (!one.id || !one.email || stopped.has(one.id)) continue;
    const words = message(one);
    if (!words) continue;
    const sent = await sendTransactionalEmail(
      settings.config!,
      { to: one.email, ...words },
      `summary-${kind}-${page.siteId}-${period.from}-${one.id}`,
      'team-summary-email',
      settings.fetchFn
    );
    if (sent) done.sent += 1;
    else done.failed += 1;
  }
  return done;
}

/** Forgets which summaries went, long after they could go again. */
export async function clearOldSummaries(db: D1Database, now = new Date()) {
  const { meta } = await db
    .prepare('DELETE FROM summary_runs WHERE made_at < ?1')
    .bind(new Date(now.getTime() - KEEP_RUNS_DAYS * DAY).toISOString())
    .run();
  return meta.changes;
}
