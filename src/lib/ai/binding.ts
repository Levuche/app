// Where the built-in AI is asked: the Worker's AI binding (wrangler.jsonc).
// Off the Worker there is none; AI_STANDIN=1 (e2e/e2e.env) has a made-up AI
// answer instead (stand-in.ts), so no test ever asks a real one.
import { getCloudflareContext } from '@opennextjs/cloudflare';
import type { AiBinding } from './chat.ts';

export async function aiBinding(): Promise<AiBinding | null> {
  if (process.env.AI_STANDIN === '1')
    return (await import('./stand-in.ts')).standInAi();
  try {
    const { env } = await getCloudflareContext({ async: true });
    return (env as unknown as { AI?: AiBinding }).AI ?? null;
  } catch {
    return null;
  }
}
