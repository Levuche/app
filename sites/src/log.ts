// What the sites Worker writes to its logs when something breaks. An
// address's query can hold a buyer's order token (/order?order=&token=,
// #191), which opens that order without signing in, so no query reaches a
// log: each one is cut to "?…" in the error's message and stack.

const QUERY = /\?[^\s"'<>)\]]*/g;

/** `text` with every address's query cut to "?…". */
export function withoutQueries(text: string): string {
  return text.replace(QUERY, '?…');
}

/**
 * An error as one line safe to log: its name, message and stack with no
 * query. Anything that isn't an Error is logged only by its type.
 */
export function loggable(error: unknown): string {
  if (!(error instanceof Error)) return `(a thrown ${typeof error})`;
  const head = `${error.name}: ${withoutQueries(error.message)}`;
  return error.stack ? withoutQueries(error.stack) || head : head;
}
