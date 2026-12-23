// The end-to-end tests' D1 is one SQLite file that three programs write:
// the app (next start), the sites Worker (wrangler dev) and the tests
// themselves (e2e/database.ts). SQLite lets one of them write at a time,
// and the local D1 doesn't wait for its turn: a write that meets another
// fails at once with "database is locked: SQLITE_BUSY". Real D1 has one
// writer and never answers that. So in these tests each program waits here
// instead; nothing that ships uses this file.

const LOCKED = /SQLITE_BUSY|database is locked/;

/** Whether a write failed only because another program was writing. */
export const isLocked = (error) =>
  LOCKED.test(String(error?.message ?? error)) ||
  LOCKED.test(String(error?.cause?.message ?? ''));

/** How long a write waits for its turn before its error is let through. */
const PATIENCE_MS = 10_000;

/** Runs it, again while the database is locked: a refused write wrote nothing. */
async function whenFree(run) {
  const until = Date.now() + PATIENCE_MS;
  for (;;) {
    try {
      return await run();
    } catch (error) {
      if (!isLocked(error) || Date.now() > until) throw error;
      // Not in step with whoever else is waiting.
      await new Promise((done) => setTimeout(done, 10 + Math.random() * 40));
    }
  }
}

/** The statement behind a patient one, which a batch needs as it is. */
const real = new WeakMap();

function patientStatement(statement) {
  const patient = {
    bind: (...values) => patientStatement(statement.bind(...values)),
    run: () => whenFree(() => statement.run()),
    all: () => whenFree(() => statement.all()),
    first: (...column) => whenFree(() => statement.first(...column)),
    raw: (...options) => whenFree(() => statement.raw(...options)),
  };
  real.set(patient, statement);
  return patient;
}

/** The same D1, whose reads and writes wait while the file is locked. */
export function patientD1(db) {
  return new Proxy(db, {
    get(target, name) {
      if (name === 'prepare')
        return (sql) => patientStatement(target.prepare(sql));
      if (name === 'batch')
        return (statements) =>
          whenFree(() =>
            target.batch(statements.map((one) => real.get(one) ?? one))
          );
      if (name === 'withSession')
        return (...from) => patientD1(target.withSession(...from));
      const value = Reflect.get(target, name);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
}
