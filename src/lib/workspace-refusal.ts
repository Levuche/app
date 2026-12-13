// Why Buildbase refused to make a workspace, for the logs. Server code only.
/**
 * Logs why Buildbase refused to make a workspace (a new page), so a refusal
 * that people see as "as many pages as your account allows" can be told
 * apart: 402 `PLAN_LIMIT_REACHED` is a plan ceiling, 403 means creation is
 * off for the org. Only the status, Buildbase's code and the limit's name:
 * never the person, the page name or the session.
 */
export function logWorkspaceRefusal(where: string, error: unknown) {
  const { status, code, limit, slug } = (error ?? {}) as {
    status?: number;
    code?: unknown;
    limit?: unknown;
    slug?: unknown;
  };
  const text = (value: unknown) =>
    typeof value === 'string' && /^[\w.:-]{1,64}$/.test(value)
      ? value
      : undefined;
  console.error(
    JSON.stringify({
      message: 'Buildbase refused to make a workspace',
      where,
      status: typeof status === 'number' ? status : undefined,
      code: text(code),
      limit: text(limit) ?? text(slug),
    })
  );
}
