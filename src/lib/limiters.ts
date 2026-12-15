// Cloudflare's rate limit bindings (wrangler.jsonc "ratelimits") counted
// by key. Off the Worker (`next start`, tests) there is no binding, and a
// failing binding never blocks anyone. rate-limit.ts adds the sign-in limit,
// which answers with a 429 page.
import { getCloudflareContext } from '@opennextjs/cloudflare';

export type Limiter = {
  limit(options: { key: string }): Promise<{ success: boolean }>;
};

/**
 * Whether `key` has used up its tries on the LINK_LIMITER binding (reading a
 * linked page, #5). Off the Worker there is no binding, and a failing
 * binding never blocks anyone.
 */
export async function linkReadsUsedUp(key: string) {
  try {
    const { env } = getCloudflareContext();
    const limiter = (env as unknown as { LINK_LIMITER?: Limiter }).LINK_LIMITER;
    const result = await limiter?.limit({ key });
    return Boolean(result && !result.success);
  } catch {
    return false;
  }
}

/**
 * Whether an AI agent acting for a creator (`key` is the user and the agent)
 * has used up its calls a minute on the AGENT_LIMITER binding
 * (docs/AGENTS.md). Off the Worker there is no binding, and a failing
 * binding never blocks anyone.
 */
export async function agentCallsUsedUp(key: string) {
  try {
    const { env } = getCloudflareContext();
    const limiter = (env as unknown as { AGENT_LIMITER?: Limiter })
      .AGENT_LIMITER;
    const result = await limiter?.limit({ key });
    return Boolean(result && !result.success);
  } catch {
    return false;
  }
}

/** Whether `key` has used up its tries on the rate limit binding `name`. */
async function usedUp(name: string, key: string) {
  try {
    const { env } = getCloudflareContext();
    const limiter = (env as unknown as Record<string, Limiter | undefined>)[
      name
    ];
    const result = await limiter?.limit({ key });
    return Boolean(result && !result.success);
  } catch {
    return false;
  }
}

/**
 * Whether a creator (`userId`) has used up their agent calls a minute across
 * all their agents together, on the AGENT_USER_LIMITER binding, so running
 * several agents can't multiply AGENT_LIMITER (scale check, Dec 2026).
 */
export const creatorAgentCallsUsedUp = (userId: string) =>
  usedUp('AGENT_USER_LIMITER', userId);

/**
 * Whether a person (`userId`) has used up their dashboard saves a minute, on
 * the SAVE_LIMITER binding: more than anyone types, less than a stuck
 * script (scale check, Dec 2026).
 */
export const savesUsedUp = (userId: string) => usedUp('SAVE_LIMITER', userId);
