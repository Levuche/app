/*
 * Keeps the two groups of tables apart in tests (docs/DATABASE.md, "Two
 * groups of tables"): the selling tables, and every other one. `groupedD1`
 * stands in for a D1 and throws when one statement, or one batch, names
 * tables of both, as two databases would. The learners' tables (a real
 * second database, src/lib/courses/learning-db.ts) are a third.
 */
import type {
  D1Database,
  D1PreparedStatement,
} from '@cloudflare/workers-types';
import { LEARNING_TABLES } from '../lib/courses/learning-db.ts';
import { SELLING_TABLES } from '../lib/selling/db.ts';

const selling = new Set(SELLING_TABLES);
const learning = new Set(LEARNING_TABLES);
/** What stands where a table would, in either database. */
const NO_TABLE = /^(set|json_each|json_tree|sqlite_\w+|pragma_\w+)$/;

const tablesIn = (sql: string) => {
  // A name given in the statement itself is no table.
  const own = new Set(
    [...sql.matchAll(/\bwith\s+(?:recursive\s+)?(\w+)/gi)].map((match) =>
      match[1].toLowerCase()
    )
  );
  return [
    ...new Set(
      [...sql.matchAll(/\b(?:from|join|into|update)\s+["`]?(\w+)/gi)]
        .map((match) => match[1].toLowerCase())
        .filter((name) => !NO_TABLE.test(name) && !own.has(name))
    ),
  ];
};

/** The tables of the app's database a SQL text names, by group. */
export function groupsOf(sql: string): { selling: string[]; pages: string[] } {
  const names = tablesIn(sql).filter((name) => !learning.has(name));
  return {
    selling: names.filter((name) => selling.has(name)),
    pages: names.filter((name) => !selling.has(name)),
  };
}

/** The tables of the learners' database a SQL text names. */
export const learningIn = (sql: string): string[] =>
  tablesIn(sql).filter((name) => learning.has(name));

/** The tables of different groups that these texts name together, or null. */
export function mixOf(...texts: readonly string[]): string | null {
  const found = texts.map(groupsOf);
  const groups = [
    new Set(texts.flatMap(learningIn)),
    new Set(found.flatMap((one) => one.selling)),
    new Set(found.flatMap((one) => one.pages)),
  ].filter((group) => group.size);
  return groups.length > 1
    ? groups.map((group) => [...group].join(', ')).join(' with ')
    : null;
}

function refuseMix(what: string, texts: readonly string[]) {
  const mix = mixOf(...texts);
  if (mix)
    throw new Error(
      `One ${what} names selling and page tables together: ${mix}`
    );
}

interface Known {
  sql: string;
  statement: D1PreparedStatement;
}

/** The same D1, which refuses a statement or a batch over both groups. */
export function groupedD1<Database extends object = D1Database>(
  db: Database
): Database {
  const known = new WeakMap<object, Known>();
  const watch = (statement: D1PreparedStatement, sql: string) => {
    const watched = new Proxy(statement, {
      get(target, name) {
        if (name === 'bind')
          return (...values: unknown[]) => watch(target.bind(...values), sql);
        const value = Reflect.get(target, name);
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
    known.set(watched, { sql, statement });
    return watched;
  };
  return new Proxy(db, {
    get(target, name) {
      const real = target as unknown as D1Database;
      if (name === 'prepare')
        return (sql: string) => {
          refuseMix('statement', [sql]);
          return watch(real.prepare(sql), sql);
        };
      if (name === 'batch')
        return (statements: D1PreparedStatement[]) => {
          const all = statements.map(
            (one) => known.get(one) ?? { sql: '', statement: one }
          );
          refuseMix(
            'batch',
            all.map((one) => one.sql)
          );
          return real.batch(all.map((one) => one.statement));
        };
      const value = Reflect.get(target, name);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
}
