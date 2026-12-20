/*
 * What the Answers tab and its CSV share: how a section is named for the
 * creator, and how the address's search parameters become a filter, so the
 * download holds exactly the answers the screen lists.
 */
import { blockPanel } from './blocks.ts';
import { type AnswerFilter, type AnswerSection, cleanOffset } from './forms.ts';
import { type TableQuery, tableHref } from './table.ts';

/**
 * What a section is called once it's gone from the page and the version
 * its answers came from can't be read either.
 */
export const REMOVED_SECTION = 'Removed section';

/**
 * Names for the sections answers came from, in creators' words: its kind
 * ("Form", "Contact form", "Newsletter sign-up"), then its own title. A
 * section taken off the page keeps that name and says "(removed)" (#703).
 * Two sections that would read the same are numbered.
 */
export function sectionNames(sections: readonly AnswerSection[]) {
  const names = new Map<string, string>();
  const seen = new Map<string, number>();
  for (const one of sections) {
    const kind = one.type ? (blockPanel(one.type)?.label ?? 'Form') : null;
    let name = kind
      ? one.title && one.title !== kind
        ? `${kind}: ${one.title}`
        : kind
      : REMOVED_SECTION;
    if (kind && one.removed) name = `${name} (removed)`;
    const n = (seen.get(name) ?? 0) + 1;
    seen.set(name, n);
    if (n > 1) name = `${name} (${n})`;
    names.set(one.blockId, name);
  }
  return (blockId: string) => names.get(blockId) ?? REMOVED_SECTION;
}

type Params = Record<string, string | string[] | undefined>;

const one = (value: string | string[] | undefined) =>
  (Array.isArray(value) ? value[0] : value)?.trim() ?? '';

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * The filter and page an address asks for, in the shared table's words
 * (src/lib/table.ts): `q`, `state` (the section's block id; `section` from
 * older links), `page`, and the Answers tab's own `from`, `to` and `tz`.
 */
export function readAnswerQuery(params: Params | URLSearchParams) {
  const get = (name: string) =>
    params instanceof URLSearchParams
      ? (params.get(name)?.trim() ?? '')
      : one(params[name]);
  const from = DAY.test(get('from')) ? get('from') : '';
  const to = DAY.test(get('to')) ? get('to') : '';
  const filter: AnswerFilter = {
    blockId: get('state') || get('section') || undefined,
    search: get('q').slice(0, 100) || undefined,
    // A span typed backwards is read forwards.
    from: from && to && from > to ? to : from || undefined,
    to: from && to && from > to ? from : to || undefined,
    tz: cleanOffset(get('tz')),
  };
  const page = Number(get('page'));
  return {
    filter,
    page: Number.isInteger(page) && page > 1 ? Math.min(page, 10_000) : 1,
  };
}

/** Whether a filter narrows anything (the time zone alone doesn't). */
export const isFiltered = (filter: AnswerFilter) =>
  Boolean(filter.blockId || filter.search || filter.from || filter.to);

/**
 * The search parameters for a filter and page, as the shared table writes
 * them (tableHref), for links that keep them.
 */
export const answerQuery = (filter: AnswerFilter, page = 1) =>
  tableHref('', tableQueryOf(filter, page));

/**
 * The shared table's query for a filter and page (src/lib/table.ts), so its
 * search box, filter links and pager build the same addresses as
 * answerQuery: tableHref(base, tableQueryOf(f, p), changes).
 */
export function tableQueryOf(filter: AnswerFilter, page = 1): TableQuery {
  const rest: Record<string, string> = {};
  if (filter.from) rest.from = filter.from;
  if (filter.to) rest.to = filter.to;
  if (filter.tz && (filter.from || filter.to)) rest.tz = String(filter.tz);
  return { q: filter.search ?? '', state: filter.blockId ?? '', page, rest };
}
