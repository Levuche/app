/**
 * A small JSON Schema check for the selling contract test (#185): the parts
 * of JSON Schema that Buildbase's published API contract uses for answers
 * (type, required, properties, additionalProperties, items, enum, const and
 * pattern). It answers every problem found, each with where it is, so a
 * test failure says which key moved.
 */
export type Schema = {
  type?: string | readonly string[];
  required?: readonly string[];
  properties?: Readonly<Record<string, Schema>>;
  additionalProperties?: boolean | Schema;
  items?: Schema;
  enum?: readonly unknown[];
  const?: unknown;
  pattern?: string;
  description?: string;
};

function typeOf(value: unknown): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  if (typeof value === 'number')
    return Number.isInteger(value) ? 'integer' : 'number';
  return typeof value;
}

function typeFits(want: string, got: string): boolean {
  return want === got || (want === 'number' && got === 'integer');
}

/** Every way `value` differs from `schema`, empty when it fits. */
export function schemaProblems(
  schema: Schema,
  value: unknown,
  where = '$'
): string[] {
  const problems: string[] = [];
  const got = typeOf(value);
  if (schema.type !== undefined) {
    const wanted =
      typeof schema.type === 'string' ? [schema.type] : schema.type;
    if (!wanted.some((want) => typeFits(want, got)))
      return [`${where}: expected ${wanted.join(' or ')}, got ${got}`];
  }
  if ('const' in schema && value !== schema.const)
    problems.push(`${where}: expected ${JSON.stringify(schema.const)}`);
  if (schema.enum && !schema.enum.includes(value))
    problems.push(
      `${where}: ${JSON.stringify(value)} is not one of ${JSON.stringify(schema.enum)}`
    );
  if (
    schema.pattern !== undefined &&
    typeof value === 'string' &&
    !new RegExp(schema.pattern).test(value)
  )
    problems.push(`${where}: does not match ${schema.pattern}`);
  if (got === 'object') {
    const record = value as Record<string, unknown>;
    for (const key of schema.required ?? [])
      if (!(key in record)) problems.push(`${where}.${key}: missing`);
    for (const [key, inner] of Object.entries(record)) {
      const known = schema.properties?.[key];
      if (known)
        problems.push(...schemaProblems(known, inner, `${where}.${key}`));
      else if (schema.additionalProperties === false)
        problems.push(`${where}.${key}: not in the contract`);
      else if (typeof schema.additionalProperties === 'object')
        problems.push(
          ...schemaProblems(
            schema.additionalProperties,
            inner,
            `${where}.${key}`
          )
        );
    }
  }
  if (got === 'array' && schema.items) {
    const items = schema.items;
    (value as unknown[]).forEach((inner, index) =>
      problems.push(...schemaProblems(items, inner, `${where}[${index}]`))
    );
  }
  return problems;
}

/**
 * Where two answers differ in shape: a key one has and the other hasn't, or
 * a value of another type. Values themselves may differ (ids, times); arrays
 * are compared by their first item. For checking the stand-in against a
 * recorded answer.
 */
export function shapeDifferences(
  ours: unknown,
  recorded: unknown,
  where = '$'
): string[] {
  const a = typeOf(ours);
  const b = typeOf(recorded);
  const numbers = (t: string) => t === 'integer' || t === 'number';
  if (a !== b && !(numbers(a) && numbers(b)))
    return [`${where}: stand-in has ${a}, recorded has ${b}`];
  if (a === 'array') {
    const [first] = ours as unknown[];
    const [other] = recorded as unknown[];
    return first === undefined || other === undefined
      ? []
      : shapeDifferences(first, other, `${where}[0]`);
  }
  if (a !== 'object') return [];
  const left = ours as Record<string, unknown>;
  const right = recorded as Record<string, unknown>;
  const differences: string[] = [];
  for (const key of new Set([...Object.keys(left), ...Object.keys(right)])) {
    if (!(key in left)) differences.push(`${where}.${key}: only recorded`);
    else if (!(key in right))
      differences.push(`${where}.${key}: only in the stand-in`);
    else
      differences.push(
        ...shapeDifferences(left[key], right[key], `${where}.${key}`)
      );
  }
  return differences;
}
