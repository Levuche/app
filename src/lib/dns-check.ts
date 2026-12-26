// The nightly check of our DNS and of when our domain names end (#1537,
// .github/workflows/nightly.yml, scripts/dns-check.mjs). It asks a public
// DNS-over-HTTPS resolver for each record in DNS_RECORDS and compares the
// answers, and asks each domain's registry over RDAP when the name ends. No
// Cloudflare token: everything it reads is public. Plain TS with no
// imports, so the script and `npm test` both read it. How to change the
// list and read a failure: docs/DEPLOY.md, "The nightly DNS and domain
// check".

export type RecordType = 'A' | 'AAAA' | 'CNAME' | 'MX' | 'NS' | 'TXT';

/**
 * What the answers must be:
 * - `'cloudflare'`: at least one address, every one in Cloudflare's
 *   published ranges (a proxied name: its own value, such as `100::`, is
 *   never shown);
 * - `{ endsWith }`: at least one answer, every one ending with this;
 * - a list: exactly these answers, in any order;
 * - `'present'`: at least one answer, whatever it is (not pinned yet);
 * - `'unconfirmed'`: only printed, never fails, until the owner confirms
 *   the record is meant to be there and pins it.
 */
export type Expect =
  | 'cloudflare'
  | 'present'
  | 'unconfirmed'
  | { endsWith: string }
  | readonly string[];

export interface ExpectedRecord {
  name: string;
  type: RecordType;
  expect: Expect;
  /**
   * TXT only: just the answers that start with this are read, printed and
   * compared, so a verification token on the same name never is.
   */
  prefix?: string;
  /** Why it matters, in a few words. */
  why: string;
}

/**
 * A made-up handle on levuche.page: it answers only through the wildcard
 * record, so it checks every creator page's address.
 */
export const WILDCARD_PROBE = 'nightly-dns-check.levuche.page';

/**
 * The records that matter. Only what anyone can read in DNS anyway: never a
 * verification token or an account id. The `'present'` and `'unconfirmed'`
 * rows are the owner's to pin from what a run printed (docs/DEPLOY.md).
 */
export const DNS_RECORDS: readonly ExpectedRecord[] = [
  {
    name: 'levuche.com',
    type: 'NS',
    expect: { endsWith: '.ns.cloudflare.com' },
    why: 'who answers for levuche.com',
  },
  {
    name: 'levuche.com',
    type: 'A',
    expect: 'cloudflare',
    why: 'the website',
  },
  {
    name: 'www.levuche.com',
    type: 'A',
    expect: 'cloudflare',
    why: 'the redirect to levuche.com',
  },
  {
    name: 'dev.levuche.com',
    type: 'A',
    expect: 'cloudflare',
    why: 'the dev website',
  },
  {
    name: 'app.levuche.com',
    type: 'A',
    expect: 'cloudflare',
    why: 'the app',
  },
  {
    name: 'app-dev.levuche.com',
    type: 'A',
    expect: 'cloudflare',
    why: 'the dev app',
  },
  {
    name: 'sites-dev.levuche.com',
    type: 'A',
    expect: 'cloudflare',
    why: 'dev creator pages',
  },
  {
    // TODO(#1537): pin the target a run printed, e.g. ['<host>'].
    name: 'status.levuche.com',
    type: 'CNAME',
    expect: 'present',
    why: 'the status page (DNS only, not proxied)',
  },
  {
    name: 'levuche.page',
    type: 'NS',
    expect: { endsWith: '.ns.cloudflare.com' },
    why: 'who answers for levuche.page',
  },
  {
    name: 'levuche.page',
    type: 'A',
    expect: 'cloudflare',
    why: 'the levuche.page intro',
  },
  {
    name: WILDCARD_PROBE,
    type: 'A',
    expect: 'cloudflare',
    why: 'every creator page (the * record)',
  },
  {
    name: 'domains.levuche.page',
    type: 'A',
    expect: 'cloudflare',
    why: "creators' own domains (the fallback origin)",
  },
  {
    name: 'levuche.com',
    type: 'MX',
    expect: 'unconfirmed',
    why: 'mail to levuche.com',
  },
  {
    name: 'levuche.com',
    type: 'TXT',
    prefix: 'v=spf1',
    expect: 'unconfirmed',
    why: 'who may send mail as levuche.com (SPF)',
  },
  {
    name: '_dmarc.levuche.com',
    type: 'TXT',
    prefix: 'v=DMARC1',
    expect: 'unconfirmed',
    why: 'what to do with mail that fails SPF (DMARC)',
  },
  {
    name: 'levuche.page',
    type: 'TXT',
    prefix: 'v=spf1',
    expect: 'unconfirmed',
    why: 'who may send mail as levuche.page (SPF)',
  },
  {
    name: '_dmarc.levuche.page',
    type: 'TXT',
    prefix: 'v=DMARC1',
    expect: 'unconfirmed',
    why: 'what to do with mail that fails SPF (DMARC)',
  },
];

/** The domain names whose end dates are read. */
export const DOMAINS = ['levuche.com', 'levuche.page'] as const;

/** Red at or under this many days left; a warning at or under WARN_DAYS. */
export const FAIL_DAYS = 30;
export const WARN_DAYS = 60;

/** Public resolvers, tried in order: the second only when the first fails. */
export const RESOLVERS = [
  'https://dns.google/resolve',
  'https://cloudflare-dns.com/dns-query',
] as const;

/** Cloudflare's published address ranges (public, no token). */
export const CLOUDFLARE_IPS_URL = 'https://api.cloudflare.com/client/v4/ips';

/** IANA's list of each top-level domain's RDAP server. */
export const RDAP_BOOTSTRAP_URL = 'https://data.iana.org/rdap/dns.json';

const TYPE_CODE: Record<RecordType, number> = {
  A: 1,
  NS: 2,
  CNAME: 5,
  MX: 15,
  TXT: 16,
  AAAA: 28,
};

type Fetch = (
  url: string,
  init?: { headers?: Record<string, string>; signal?: AbortSignal }
) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

const TIMEOUT_MS = 20_000;

/**
 * `fetchImpl(url)`, asked a second time when the first try throws or isn't
 * ok, so one dropped connection doesn't turn the night red.
 */
async function fetchTwice(
  fetchImpl: Fetch,
  url: string,
  headers?: Record<string, string>
): ReturnType<Fetch> {
  try {
    const answer = await fetchImpl(url, {
      headers,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (answer.ok) return answer;
  } catch {
    // Tried again below.
  }
  return fetchImpl(url, { headers, signal: AbortSignal.timeout(TIMEOUT_MS) });
}

/** One answer as written in the list: lower case, no final dot. */
export function normalizeAnswer(type: RecordType, data: string): string {
  if (type === 'TXT') {
    // A TXT answer comes quoted, long ones in several strings.
    const parts = data.match(/"((?:[^"\\]|\\.)*)"/g);
    return parts
      ? parts.map((part) => part.slice(1, -1).replace(/\\(.)/g, '$1')).join('')
      : data;
  }
  if (type === 'A' || type === 'AAAA') return data.trim().toLowerCase();
  return data.trim().toLowerCase().replace(/\.$/, '');
}

export type Lookup =
  { ok: true; answers: string[] } | { ok: false; reason: string };

interface DohAnswer {
  Status?: number;
  Answer?: { type?: number; data?: string }[];
}

const DNS_STATUS: Record<number, string> = {
  2: 'the resolver could not get an answer (SERVFAIL)',
  5: 'the resolver refused (REFUSED)',
};

/**
 * Asks the resolvers in turn for one record. NXDOMAIN and an empty answer
 * are both "no answers"; a SERVFAIL (a broken zone or DNSSEC) is a problem
 * of its own.
 */
export async function lookup(
  record: Pick<ExpectedRecord, 'name' | 'type' | 'prefix'>,
  fetchImpl: Fetch,
  resolvers: readonly string[] = RESOLVERS
): Promise<Lookup> {
  let reason = 'no resolver answered';
  for (const resolver of resolvers) {
    let body: DohAnswer;
    try {
      const url = `${resolver}?name=${encodeURIComponent(record.name)}&type=${record.type}`;
      const answer = await fetchImpl(url, {
        headers: { accept: 'application/dns-json' },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!answer.ok) {
        reason = `the resolver answered HTTP ${answer.status}`;
        continue;
      }
      body = (await answer.json()) as DohAnswer;
    } catch {
      reason = 'no resolver answered';
      continue;
    }
    const status = body.Status ?? 0;
    if (status !== 0 && status !== 3)
      return {
        ok: false,
        reason:
          DNS_STATUS[status] ?? `the resolver answered DNS code ${status}`,
      };
    const code = TYPE_CODE[record.type];
    let answers = (body.Answer ?? [])
      .filter((one) => one.type === code && typeof one.data === 'string')
      .map((one) => normalizeAnswer(record.type, one.data as string));
    if (record.prefix) {
      const prefix = record.prefix.toLowerCase();
      answers = answers.filter((one) => one.toLowerCase().startsWith(prefix));
    }
    return { ok: true, answers: [...new Set(answers)].sort() };
  }
  return { ok: false, reason };
}

/** IPv4 or IPv6 address as a number and its width, or null. */
function addressBits(address: string): { value: bigint; bits: number } | null {
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(address)) {
    const parts = address.split('.').map(Number);
    if (parts.some((part) => part > 255)) return null;
    return {
      value: parts.reduce((all, part) => (all << 8n) | BigInt(part), 0n),
      bits: 32,
    };
  }
  if (!address.includes(':')) return null;
  const [head, tail = ''] = address.toLowerCase().split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  if (!address.includes('::') && left.length !== 8) return null;
  const groups = [
    ...left,
    ...Array(8 - left.length - right.length).fill('0'),
    ...right,
  ];
  if (groups.length !== 8 || groups.some((g) => !/^[0-9a-f]{1,4}$/.test(g)))
    return null;
  return {
    value: groups.reduce((all, g) => (all << 16n) | BigInt(`0x${g}`), 0n),
    bits: 128,
  };
}

/** Whether `address` is inside one of `ranges` (CIDR, v4 or v6). */
export function inRanges(address: string, ranges: readonly string[]): boolean {
  const ip = addressBits(address);
  if (!ip) return false;
  return ranges.some((range) => {
    const [base, size] = range.split('/');
    const net = addressBits(base);
    const prefix = Number(size);
    if (!net || net.bits !== ip.bits || !(prefix >= 0 && prefix <= ip.bits))
      return false;
    const shift = BigInt(ip.bits - prefix);
    return ip.value >> shift === net.value >> shift;
  });
}

/** Cloudflare's published ranges, or null when they couldn't be read. */
export async function cloudflareRanges(
  fetchImpl: Fetch
): Promise<string[] | null> {
  try {
    const answer = await fetchTwice(fetchImpl, CLOUDFLARE_IPS_URL);
    if (!answer.ok) return null;
    const body = (await answer.json()) as {
      result?: { ipv4_cidrs?: string[]; ipv6_cidrs?: string[] };
    };
    const ranges = [
      ...(body.result?.ipv4_cidrs ?? []),
      ...(body.result?.ipv6_cidrs ?? []),
    ];
    return ranges.length ? ranges : null;
  } catch {
    return null;
  }
}

/**
 * What's wrong with one record's answers, in plain words, or null. `ranges`
 * is Cloudflare's, needed only for `'cloudflare'` rows.
 */
export function recordProblem(
  record: ExpectedRecord,
  found: Lookup,
  ranges: readonly string[] | null
): string | null {
  const label = `${record.name} ${record.type}${record.prefix ? ` (${record.prefix})` : ''}`;
  if (record.expect === 'unconfirmed') return null;
  if (!found.ok) return `${label}: ${found.reason}.`;
  const { answers } = found;
  if (!answers.length) return `${label} is missing (${record.why}).`;
  const expect = record.expect;
  if (expect === 'present') return null;
  if (expect === 'cloudflare') {
    if (!ranges) return `${label}: couldn't read Cloudflare's address ranges.`;
    const outside = answers.filter((one) => !inRanges(one, ranges));
    return outside.length
      ? `${label} points outside Cloudflare: ${outside.join(', ')} (${record.why}; it should be proxied).`
      : null;
  }
  if ('endsWith' in expect) {
    const end = expect.endsWith.toLowerCase();
    const other = answers.filter((one) => !one.endsWith(end));
    return other.length
      ? `${label} changed: ${other.join(', ')} doesn't end with ${end} (${record.why}).`
      : null;
  }
  const want = [
    ...new Set(expect.map((one) => normalizeAnswer(record.type, one))),
  ];
  const missing = want.filter((one) => !answers.includes(one));
  const extra = answers.filter((one) => !want.includes(one));
  if (!missing.length && !extra.length) return null;
  const said = [
    missing.length ? `expected ${missing.join(', ')}` : '',
    extra.length ? `found ${extra.join(', ')}` : '',
  ].filter(Boolean);
  return `${label} changed: ${said.join('; ')} (${record.why}).`;
}

/** The RDAP base address for a domain's top-level domain, or null. */
export function rdapBase(bootstrap: unknown, domain: string): string | null {
  const tld = domain.split('.').pop()?.toLowerCase();
  const services = (bootstrap as { services?: unknown })?.services;
  if (!tld || !Array.isArray(services)) return null;
  for (const service of services) {
    if (!Array.isArray(service)) continue;
    const [tlds, urls] = service as [unknown, unknown];
    if (!Array.isArray(tlds) || !Array.isArray(urls)) continue;
    if (!tlds.map((one) => String(one).toLowerCase()).includes(tld)) continue;
    const url =
      urls.find((one) => String(one).startsWith('https://')) ?? urls[0];
    if (typeof url !== 'string') return null;
    return url.endsWith('/') ? url : `${url}/`;
  }
  return null;
}

/** The end date in an RDAP domain answer, or null. */
export function expiryDate(rdap: unknown): Date | null {
  const events = (rdap as { events?: unknown })?.events;
  if (!Array.isArray(events)) return null;
  const event = events.find(
    (one) => (one as { eventAction?: unknown })?.eventAction === 'expiration'
  ) as { eventDate?: unknown } | undefined;
  if (typeof event?.eventDate !== 'string') return null;
  const date = new Date(event.eventDate);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Whole days from `now` until `end` (negative once it has ended). */
export const daysLeft = (end: Date, now: Date): number =>
  Math.floor((end.getTime() - now.getTime()) / 86_400_000);

export type ExpiryLevel = 'ok' | 'warn' | 'fail';

export const expiryLevel = (days: number): ExpiryLevel =>
  days <= FAIL_DAYS ? 'fail' : days <= WARN_DAYS ? 'warn' : 'ok';

export type DomainEnd =
  | { domain: string; ok: true; ends: string; days: number; level: ExpiryLevel }
  | { domain: string; ok: false; reason: string };

/** When each domain name ends, from its registry over RDAP. */
export async function readDomainEnds(
  domains: readonly string[],
  fetchImpl: Fetch,
  now: Date
): Promise<DomainEnd[]> {
  let bootstrap: unknown = null;
  try {
    const answer = await fetchTwice(fetchImpl, RDAP_BOOTSTRAP_URL);
    if (answer.ok) bootstrap = await answer.json();
  } catch {
    // Said below, for each domain.
  }
  const ends: DomainEnd[] = [];
  for (const domain of domains) {
    const base = rdapBase(bootstrap, domain);
    if (!base) {
      ends.push({
        domain,
        ok: false,
        reason: bootstrap
          ? "IANA's list names no RDAP server for it"
          : "couldn't read IANA's list of RDAP servers",
      });
      continue;
    }
    let end: Date | null = null;
    let reason = "the registry's answer has no end date";
    try {
      const answer = await fetchTwice(fetchImpl, `${base}domain/${domain}`, {
        accept: 'application/rdap+json',
      });
      if (answer.ok) end = expiryDate(await answer.json());
      else reason = `the registry answered HTTP ${answer.status}`;
    } catch {
      reason = "the registry didn't answer";
    }
    if (!end) {
      ends.push({ domain, ok: false, reason });
      continue;
    }
    const days = daysLeft(end, now);
    ends.push({
      domain,
      ok: true,
      ends: end.toISOString().slice(0, 10),
      days,
      level: expiryLevel(days),
    });
  }
  return ends;
}

export interface DnsReport {
  /** Each record with what was found, for the log. */
  seen: { record: ExpectedRecord; found: Lookup }[];
  ends: DomainEnd[];
  /** Red: the job fails. */
  problems: string[];
  /** Amber: the job passes, and the report job opens an issue. */
  warnings: string[];
}

/** Reads every record and end date and says what's wrong. */
export async function runDnsCheck({
  fetchImpl,
  now,
  records = DNS_RECORDS,
  domains = DOMAINS,
}: {
  fetchImpl: Fetch;
  now: Date;
  records?: readonly ExpectedRecord[];
  domains?: readonly string[];
}): Promise<DnsReport> {
  const ranges = records.some((record) => record.expect === 'cloudflare')
    ? await cloudflareRanges(fetchImpl)
    : null;
  const seen: DnsReport['seen'] = [];
  const problems: string[] = [];
  for (const record of records) {
    const found = await lookup(record, fetchImpl);
    seen.push({ record, found });
    const problem = recordProblem(record, found, ranges);
    if (problem) problems.push(problem);
  }
  const warnings: string[] = [];
  const ends = await readDomainEnds(domains, fetchImpl, now);
  for (const end of ends) {
    if (!end.ok) problems.push(`${end.domain}: ${end.reason}.`);
    else if (end.level === 'fail')
      problems.push(
        `${end.domain} ends on ${end.ends}, in ${end.days} days: renew it now.`
      );
    else if (end.level === 'warn')
      warnings.push(
        `${end.domain} ends on ${end.ends}, in ${end.days} days: check that it renews.`
      );
  }
  return { seen, ends, problems, warnings };
}

/** The log's lines: every record as seen, then each end date. */
export function reportLines(report: DnsReport): string[] {
  const lines = report.seen.map(({ record, found }) => {
    const label = `${record.name} ${record.type}${record.prefix ? ` (${record.prefix})` : ''}`;
    const value = !found.ok
      ? `not read: ${found.reason}`
      : found.answers.length
        ? found.answers.join(', ')
        : 'none';
    const pin =
      record.expect === 'present' || record.expect === 'unconfirmed'
        ? ' [not pinned yet]'
        : '';
    return `${label}: ${value}${pin}`;
  });
  for (const end of report.ends)
    lines.push(
      end.ok
        ? `${end.domain} ends on ${end.ends} (${end.days} days)`
        : `${end.domain} end date: not read (${end.reason})`
    );
  return lines;
}
