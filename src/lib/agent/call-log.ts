// How a failed agent call is logged. Cloudflare Issues groups what is
// logged with console.error, and its alerts mail the team (docs/DEPLOY.md,
// "Error alerts"), so only a fault of Levuche's or of a service it uses is
// an error. A refusal (an agent sent a picture size that doesn't fit, or
// named a page that isn't the creator's) went as it should: a warning.
import { McpToolError } from '@buildbase/sdk/mcp';

/**
 * The codes of a McpToolError that stand for a fault, not a refusal. Any
 * other code is a fault too when it carries a 5xx status, as when pictures
 * can't be kept (`not_available` alone is a refusal: a page that doesn't
 * sell has no products).
 */
const FAULTS = new Set([
  'upstream_error',
  // The SDK's own: a 5xx, no answer from upstream, and an error thrown
  // without a code.
  'server_error',
  'unavailable',
  'tool_error',
]);

/** Whether a failed call is only the agent being told no. */
export const isRefusal = (error: unknown) =>
  error instanceof McpToolError &&
  !FAULTS.has(error.code) &&
  !(error.status && error.status >= 500);

/** Logs a failed agent call: a refusal as a warning, a fault as an error. */
export function logFailedCall(
  error: Error,
  { method, tool }: { method?: string; tool?: string }
) {
  const refused = isRefusal(error);
  const line = JSON.stringify({
    message: refused ? 'Agent call refused' : 'Agent call failed',
    method,
    tool,
    error: error.message,
  });
  if (refused) console.warn(line);
  else console.error(line);
}
