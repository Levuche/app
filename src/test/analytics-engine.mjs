/*
 * A stand-in for Cloudflare's Analytics Engine SQL API, for tests (#460):
 * it keeps points in memory and answers the queries src/lib/page-stats.ts
 * writes (SELECT … FROM <dataset> WHERE … GROUP BY … ORDER BY … LIMIT …),
 * as JSON like the real API ({ data: [...] }, sums as strings). Not a SQL
 * engine: anything else throws, so a query the reader starts writing has
 * to be taught here first. Used by node tests and e2e/mock-buildbase.mjs.
 */

/**
 * @typedef {{ timestamp: string, index1: string, blobs: string[],
 *   sampleInterval?: number, dataset?: string }} Point
 */

const strip = (text) => text.trim().replace(/\s+/g, ' ');

function column(point, expr) {
  const e = expr.trim();
  let m = /^blob(\d+)$/.exec(e);
  if (m) return point.blobs[Number(m[1]) - 1] ?? '';
  if (e === 'index1') return point.index1;
  m = /^formatDateTime\(timestamp, '%Y-%m-%d'(?:, '([^']+)')?\)$/.exec(e);
  if (m)
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: m[1] ?? 'UTC',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(Date.parse(point.timestamp));
  throw new Error(`The stand-in can't read ${e}`);
}

function condition(point, cond) {
  const c = cond.trim();
  let m = /^timestamp (>=|<) toDateTime\('([\d-]+ [\d:]{8})'\)$/.exec(c);
  if (m) {
    const t = point.timestamp.replace('T', ' ').slice(0, 19);
    return m[1] === '>=' ? t >= m[2] : t < m[2];
  }
  m = /^index1 IN \((.*)\)$/.exec(c);
  if (m)
    return m[1]
      .split(',')
      .map((s) => s.trim().replace(/^'|'$/g, ''))
      .includes(point.index1);
  m = /^(blob\d+) (=|!=) '(.*)'$/.exec(c);
  if (m) {
    const v = column(point, m[1]);
    return m[2] === '=' ? v === m[3] : v !== m[3];
  }
  throw new Error(`The stand-in can't test ${c}`);
}

/** Answers one SQL query over the points. */
export function runSql(points, sqlText) {
  const sql = strip(sqlText).replace(/ FORMAT JSON$/, '');
  const m =
    /^SELECT (.+) FROM ([a-z0-9_]+) WHERE (.+?)(?: GROUP BY (.+?))?(?: ORDER BY (.+?))?(?: LIMIT (\d+))?$/.exec(
      sql
    );
  if (!m) throw new Error(`The stand-in can't read: ${sql}`);
  const [, select, dataset, where, groupBy, orderBy, limit] = m;
  const items = select.split(/, (?![^(]*\))/).map((item) => {
    const [expr, alias] = item.split(/ AS /);
    return { expr: expr.trim(), alias: (alias ?? expr).trim() };
  });
  const conds = where.split(' AND ');
  const rows = points.filter(
    (p) =>
      (p.dataset ?? dataset) === dataset && conds.every((c) => condition(p, c))
  );
  const keys = groupBy ? groupBy.split(',').map((k) => k.trim()) : [];
  const plain = items.filter((i) => !/^(SUM|MAX)\(/.test(i.expr));
  const groups = new Map();
  for (const p of rows) {
    const values = Object.fromEntries(
      plain.map((i) => [i.alias, column(p, i.expr)])
    );
    const id = JSON.stringify(keys.map((k) => values[k]));
    const g = groups.get(id) ?? { values, sum: 0, max: 0 };
    const si = p.sampleInterval ?? 1;
    g.sum += si;
    g.max = Math.max(g.max, si);
    groups.set(id, g);
  }
  if (!keys.length && !groups.size)
    groups.set('[]', { values: {}, sum: 0, max: 0 });
  let out = [...groups.values()].map((g) => {
    const row = { ...g.values };
    for (const i of items) {
      if (i.expr === 'SUM(_sample_interval)') row[i.alias] = String(g.sum);
      if (i.expr === 'MAX(_sample_interval)') row[i.alias] = String(g.max);
    }
    return row;
  });
  if (orderBy === 'n DESC') out.sort((a, b) => Number(b.n) - Number(a.n));
  else if (orderBy === 'day') out.sort((a, b) => a.day.localeCompare(b.day));
  if (limit) out = out.slice(0, Number(limit));
  return { meta: [], data: out, rows: out.length };
}

/**
 * A fetch that answers like Cloudflare's API for one account: the account
 * list and the SQL endpoint. `status` forces an answer (429, 500).
 * @param {Point[]} points
 * @param {{ account?: string, status?: number }} [options]
 */
export function standInFetch(
  points,
  { account = 'a'.repeat(32), status } = {}
) {
  const calls = [];
  const fetcher = async (input, init = {}) => {
    const url = new URL(typeof input === 'string' ? input : input.url);
    calls.push({ url: url.href, body: init.body });
    if (status) return new Response('{}', { status });
    if (url.pathname === '/client/v4/accounts')
      return Response.json({ result: [{ id: account }] });
    if (url.pathname === `/client/v4/accounts/${account}/analytics_engine/sql`)
      return Response.json(runSql(points, String(init.body)));
    return new Response('not found', { status: 404 });
  };
  return Object.assign(fetcher, { calls });
}
