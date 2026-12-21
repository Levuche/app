/*
 * What Levuche used on Cloudflare in a month (#549), for the staff cost
 * view: Workers, D1 and R2 from Cloudflare's GraphQL Analytics API,
 * Analytics Engine points from its SQL API, and own domains and visits
 * from the app's database. It uses the page stats reader's token
 * (CF_ANALYTICS_TOKEN, Account Analytics Read) and account. Each part is
 * read on its own, so one that fails leaves only its own lines unread.
 */
import type { D1Database } from '@cloudflare/workers-types';
import { accountOf, apiBase, query, type ReaderConfig } from './page-stats.ts';
import { monthSpan, r2Class, type Usage } from './running-cost.ts';

type Groups = Record<string, unknown>[];

/** One GraphQL query on the account; its groups, or null when it failed. */
async function graphql(
  config: ReaderConfig,
  account: string,
  dataset: string,
  args: string,
  fields: string
): Promise<Groups | null> {
  const body = `{ viewer { accounts(filter: { accountTag: "${account}" }) { ${dataset}(limit: 10000, ${args}) { ${fields} } } } }`;
  try {
    const response = await (config.fetch ?? fetch)(
      `${apiBase(config)}/client/v4/graphql`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${config.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ query: body }),
      }
    );
    if (!response.ok) {
      console.error(`Running cost: ${dataset} answered ${response.status}`);
      return null;
    }
    const answer = (await response.json()) as {
      data?: { viewer?: { accounts?: Record<string, Groups>[] } } | null;
      errors?: { message?: string }[] | null;
    };
    if (answer.errors?.length) {
      console.error(
        `Running cost: ${dataset}: ${answer.errors[0]?.message ?? 'error'}`
      );
      return null;
    }
    return answer.data?.viewer?.accounts?.[0]?.[dataset] ?? null;
  } catch (error) {
    console.error(`Running cost: ${dataset} couldn't be read`, error);
    return null;
  }
}

const num = (value: unknown) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};
const part = (group: Record<string, unknown>, key: string) =>
  (group[key] ?? {}) as Record<string, unknown>;

/** Workers, D1, R2 and Analytics Engine for one month (YYYY-MM). */
export async function readCloudflareUsage(
  config: ReaderConfig,
  month: string,
  now = new Date()
): Promise<Usage> {
  if (!config.token) return {};
  const { from, to } = monthSpan(month);
  const end = new Date(Math.min(Date.parse(`${to}T00:00:00Z`), now.getTime()));
  const until = end.toISOString().replace(/\.\d{3}Z$/, 'Z');
  const lastDay = new Date(end.getTime() - 1).toISOString().slice(0, 10);
  const since = `${from}T00:00:00Z`;
  if (since >= until) return {};
  const account = await accountOf(config).catch(() => null);
  if (!account) {
    console.error('Running cost: no account for the token');
    return {};
  }
  const times = `filter: { datetime_geq: "${since}", datetime_lt: "${until}" }`;
  const days = `filter: { date_geq: "${from}", date_leq: "${lastDay}" }`;
  const ask = (dataset: string, args: string, fields: string) =>
    graphql(config, account, dataset, args, fields);

  const [workers, d1Rows, d1Size, r2Size, r2Ops, points] = await Promise.all([
    ask(
      'workersInvocationsAdaptive',
      times,
      'sum { requests } quantiles { cpuTimeP50 } dimensions { scriptName }'
    ),
    ask('d1AnalyticsAdaptiveGroups', days, 'sum { rowsRead rowsWritten }'),
    ask(
      'd1StorageAdaptiveGroups',
      days,
      'max { databaseSizeBytes } dimensions { databaseId }'
    ),
    ask(
      'r2StorageAdaptiveGroups',
      times,
      'max { payloadSize metadataSize } dimensions { bucketName }'
    ),
    ask(
      'r2OperationsAdaptiveGroups',
      times,
      'sum { requests } dimensions { actionType }'
    ),
    /^[a-z_][a-z0-9_]{0,63}$/.test(config.dataset)
      ? query(
          config,
          `SELECT SUM(_sample_interval) AS n FROM ${config.dataset} WHERE timestamp >= toDateTime('${from} 00:00:00') AND timestamp < toDateTime('${to} 00:00:00')`
        )
      : ({ ok: false, reason: 'failed' } as const),
  ]);

  const usage: Usage = {};
  if (workers) {
    const byName = new Map<string, { requests: number; cpuMs: number }>();
    for (const group of workers) {
      const name = String(part(group, 'dimensions').scriptName ?? '');
      const requests = num(part(group, 'sum').requests);
      // cpuTimeP50 is in microseconds: the typical request, times requests.
      const cpuMs =
        (num(part(group, 'quantiles').cpuTimeP50) / 1000) * requests;
      const kept = byName.get(name) ?? { requests: 0, cpuMs: 0 };
      byName.set(name, {
        requests: kept.requests + requests,
        cpuMs: kept.cpuMs + cpuMs,
      });
    }
    usage.workers = [...byName]
      .map(([name, one]) => ({ name, ...one }))
      .sort((a, b) => b.requests - a.requests);
  }
  if (d1Rows && d1Size) {
    usage.d1 = {
      rowsRead: d1Rows.reduce((n, g) => n + num(part(g, 'sum').rowsRead), 0),
      rowsWritten: d1Rows.reduce(
        (n, g) => n + num(part(g, 'sum').rowsWritten),
        0
      ),
      bytes: largestEach(d1Size, 'databaseId', (g) =>
        num(part(g, 'max').databaseSizeBytes)
      ),
    };
  }
  if (r2Size && r2Ops) {
    let classA = 0;
    let classB = 0;
    for (const group of r2Ops) {
      const n = num(part(group, 'sum').requests);
      const kind = r2Class(String(part(group, 'dimensions').actionType ?? ''));
      if (kind === 'A') classA += n;
      if (kind === 'B') classB += n;
    }
    usage.r2 = {
      bytes: largestEach(r2Size, 'bucketName', (g) => {
        const max = part(g, 'max');
        return num(max.payloadSize) + num(max.metadataSize);
      }),
      classA,
      classB,
    };
  }
  if (points.ok) usage.analyticsPoints = num(points.rows[0]?.n);
  return usage;
}

/** The sum over each database or bucket of its largest size in the month. */
function largestEach(
  groups: Groups,
  key: string,
  size: (group: Record<string, unknown>) => number
): number {
  const most = new Map<string, number>();
  for (const group of groups) {
    const name = String(part(group, 'dimensions')[key] ?? '');
    most.set(name, Math.max(most.get(name) ?? 0, size(group)));
  }
  return [...most.values()].reduce((n, one) => n + one, 0);
}

/** People's page views in a month and own domains Cloudflare holds now. */
export async function readAppUsage(
  db: D1Database,
  month: string
): Promise<Pick<Usage, 'visits' | 'ownDomains'>> {
  const { from, to } = monthSpan(month);
  const [visits, domains] = await Promise.all([
    db
      .prepare(
        `SELECT COALESCE(SUM(count), 0) AS n FROM page_stats_daily WHERE kind = 'view' AND dim = 'total' AND day >= ? AND day < ?`
      )
      .bind(from, to)
      .first<{ n: number }>(),
    db
      .prepare(
        'SELECT COUNT(*) AS n FROM site_domains WHERE cloudflare_id IS NOT NULL'
      )
      .first<{ n: number }>(),
  ]);
  return { visits: num(visits?.n), ownDomains: num(domains?.n) };
}
