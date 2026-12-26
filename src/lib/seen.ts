// The value a settings form last knew was saved, sent with each save as
// `seen` (src/components/seen-field.tsx), so the server refuses to save
// over a newer change (#437). Plain TypeScript, so node's test runner
// loads it.

/** The form field SeenField fills. */
export const SEEN_FIELD = 'seen';

/**
 * The form's `seen` value, when `read` accepts it; undefined when it's
 * missing or isn't what the form sends (an old tab, or a forged form),
 * which each action refuses as "reload and try again". `field` names another
 * value sent the same way.
 */
export function seenIn<T>(
  form: FormData,
  read: (value: unknown) => T | undefined,
  field = SEEN_FIELD
): T | undefined {
  const sent = form.get(field);
  if (typeof sent !== 'string') return undefined;
  try {
    return read(JSON.parse(sent));
  } catch {
    return undefined;
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Text or null, as a stored optional setting is. */
const textOrNull = (value: unknown): value is string | null =>
  value === null || typeof value === 'string';

/**
 * Reads an object whose `keys` are each text or null, as the sharing
 * settings are; undefined for anything else.
 */
export function textFields<K extends string>(keys: readonly K[]) {
  return (value: unknown): Record<K, string | null> | undefined =>
    isRecord(value) && keys.every((key) => textOrNull(value[key]))
      ? (Object.fromEntries(keys.map((key) => [key, value[key]])) as Record<
          K,
          string | null
        >)
      : undefined;
}

/** Reads true or false; undefined for anything else. */
export const aBoolean = (value: unknown) =>
  typeof value === 'boolean' ? value : undefined;

/** Reads a non-empty string, as a saved time; undefined for anything else. */
export const aString = (value: unknown) =>
  typeof value === 'string' && value ? value : undefined;

/** Reads any JSON value, for parts compared with sameJson. */
export const anyJson = (value: unknown) => value;
