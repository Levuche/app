/*
 * Levuche's running cost on Cloudflare (#549): what each part used in a
 * month, what's included, and what it costs past that, summed for the
 * staff view (/staff/cost). Pure: src/lib/cloudflare-usage.ts reads the
 * numbers. Prices are Cloudflare's Workers Paid prices as read on
 * PRICES.checked; check them again there before trusting a total, and
 * change them here when they change (docs/DEPLOY.md, "Running cost").
 */

const MILLION = 1_000_000;
const GB = 1_000_000_000;

export const PRICES = {
  /** The day these prices were read from Cloudflare's pricing pages. */
  checked: '2026-12-21',
  /** Workers Paid: the monthly minimum, which includes the allowances. */
  base: 5,
  workerRequests: { included: 10 * MILLION, perMillion: 0.3 },
  workerCpuMs: { included: 30 * MILLION, perMillion: 0.02 },
  d1RowsRead: { included: 25_000 * MILLION, perMillion: 0.001 },
  d1RowsWritten: { included: 50 * MILLION, perMillion: 1 },
  d1StorageGb: { included: 5, perGb: 0.75 },
  /** R2 Standard storage: $0.015 a GB-month until March 2027, then $0.0185. */
  r2StorageGb: { included: 10 },
  r2ClassA: { included: 1 * MILLION, perMillion: 4.5 },
  r2ClassB: { included: 10 * MILLION, perMillion: 0.36 },
  /** Analytics Engine: priced, but Cloudflare doesn't bill it yet. */
  analyticsPoints: { included: 10 * MILLION, perMillion: 0.25, billed: false },
  /** Cloudflare for SaaS custom hostnames: creators' own domains. */
  ownDomains: { included: 100, each: 0.1 },
} as const;

/** R2's storage price for a month (YYYY-MM): it rises from March 2027. */
export const r2StoragePrice = (month: string) =>
  month < '2027-03' ? 0.015 : 0.0185;

/** What each part used in one month; a part left out couldn't be read. */
export interface Usage {
  /** Each Worker's requests and CPU time (ms). */
  workers?: { name: string; requests: number; cpuMs: number }[];
  d1?: { rowsRead: number; rowsWritten: number; bytes: number };
  r2?: { bytes: number; classA: number; classB: number };
  /** Analytics Engine points written (page views and clicks). */
  analyticsPoints?: number;
  /** Creators' own domains in use. */
  ownDomains?: number;
  /** People's page views, from the nightly totals (bots never count). */
  visits?: number;
}

export interface CostLine {
  id: string;
  label: string;
  /** How much was used, in `unit`; null when it couldn't be read. */
  used: number | null;
  unit: 'requests' | 'ms' | 'rows' | 'GB' | 'operations' | 'points' | '';
  included: number;
  /** Dollars past what's included; null when it couldn't be read. */
  amount: number | null;
  note?: string;
}

/** Dollars for `used` past `included`, at `price` for each `per` units. */
function past(used: number, included: number, price: number, per: number) {
  return (Math.max(0, used - included) / per) * price;
}

/** R2 operations by Cloudflare's classes: A writes and lists, B reads. */
export function r2Class(action: string): 'A' | 'B' | null {
  if (/^(Delete|AbortMultipartUpload)/.test(action)) return null;
  if (/^(Get|Head)|^UsageSummary$/.test(action)) return 'B';
  return 'A';
}

/** The month's cost, line by line, in the order the staff view shows. */
export function costLines(usage: Usage, month: string): CostLine[] {
  const w = usage.workers;
  const requests = w ? w.reduce((n, one) => n + one.requests, 0) : null;
  const cpuMs = w ? w.reduce((n, one) => n + one.cpuMs, 0) : null;
  const d1 = usage.d1;
  const r2 = usage.r2;
  const line = (
    id: string,
    label: string,
    used: number | null,
    unit: CostLine['unit'],
    included: number,
    cost: (used: number) => number,
    note?: string
  ): CostLine => ({
    id,
    label,
    used,
    unit,
    included,
    amount: used === null ? null : cost(used),
    ...(note ? { note } : {}),
  });
  const p = PRICES;
  return [
    {
      id: 'base',
      label: 'Workers Paid plan',
      used: null,
      unit: '',
      included: 0,
      amount: p.base,
    },
    line(
      'worker-requests',
      'Worker requests',
      requests,
      'requests',
      p.workerRequests.included,
      (n) =>
        past(n, p.workerRequests.included, p.workerRequests.perMillion, MILLION)
    ),
    line(
      'worker-cpu',
      'Worker CPU time',
      cpuMs,
      'ms',
      p.workerCpuMs.included,
      (n) => past(n, p.workerCpuMs.included, p.workerCpuMs.perMillion, MILLION),
      'An estimate: each Worker’s typical request times its requests.'
    ),
    line(
      'd1-read',
      'Database rows read',
      d1?.rowsRead ?? null,
      'rows',
      p.d1RowsRead.included,
      (n) => past(n, p.d1RowsRead.included, p.d1RowsRead.perMillion, MILLION)
    ),
    line(
      'd1-written',
      'Database rows written',
      d1?.rowsWritten ?? null,
      'rows',
      p.d1RowsWritten.included,
      (n) =>
        past(n, p.d1RowsWritten.included, p.d1RowsWritten.perMillion, MILLION)
    ),
    line(
      'd1-storage',
      'Database storage',
      d1 ? d1.bytes / GB : null,
      'GB',
      p.d1StorageGb.included,
      (n) => past(n, p.d1StorageGb.included, p.d1StorageGb.perGb, 1),
      'The largest size this month.'
    ),
    line(
      'r2-storage',
      'Picture storage',
      r2 ? r2.bytes / GB : null,
      'GB',
      p.r2StorageGb.included,
      (n) => past(n, p.r2StorageGb.included, r2StoragePrice(month), 1),
      'The largest size this month.'
    ),
    line(
      'r2-a',
      'Picture writes and lists',
      r2?.classA ?? null,
      'operations',
      p.r2ClassA.included,
      (n) => past(n, p.r2ClassA.included, p.r2ClassA.perMillion, MILLION)
    ),
    line(
      'r2-b',
      'Picture reads',
      r2?.classB ?? null,
      'operations',
      p.r2ClassB.included,
      (n) => past(n, p.r2ClassB.included, p.r2ClassB.perMillion, MILLION)
    ),
    line(
      'analytics',
      'Page stats points',
      usage.analyticsPoints ?? null,
      'points',
      p.analyticsPoints.included,
      (n) =>
        p.analyticsPoints.billed
          ? past(
              n,
              p.analyticsPoints.included,
              p.analyticsPoints.perMillion,
              MILLION
            )
          : 0,
      'Cloudflare doesn’t bill Analytics Engine yet.'
    ),
    line(
      'own-domains',
      'Own domains',
      usage.ownDomains ?? null,
      '',
      p.ownDomains.included,
      (n) => Math.max(0, n - p.ownDomains.included) * p.ownDomains.each
    ),
  ];
}

/** The month's total, and whether every line could be read. */
export function costTotal(lines: CostLine[]): {
  amount: number;
  complete: boolean;
} {
  return {
    amount: lines.reduce((sum, one) => sum + (one.amount ?? 0), 0),
    complete: lines.every((one) => one.amount !== null),
  };
}

/** Dollars for each million people's visits, or null with no visits. */
export function costPerMillionVisits(
  amount: number,
  visits: number | undefined
): number | null {
  return visits ? (amount / visits) * MILLION : null;
}

/** The first day of a month (YYYY-MM) and of the next one, both UTC. */
export function monthSpan(month: string): { from: string; to: string } {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new Error('Not a month');
  const [y, m] = month.split('-').map(Number);
  const next =
    m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
  return { from: `${month}-01`, to: `${next}-01` };
}

/** This month and the one before it, as YYYY-MM, for `now` in UTC. */
export function thisAndLastMonth(now: Date): [string, string] {
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth() + 1;
  const pad = (n: number) => String(n).padStart(2, '0');
  const last = m === 1 ? `${y - 1}-12` : `${y}-${pad(m - 1)}`;
  return [`${y}-${pad(m)}`, last];
}
