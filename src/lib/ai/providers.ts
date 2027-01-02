// The AIs the built-in AI can use (docs/BUILT-IN-AI.md), all reached through
// the Worker's one AI binding, so one Cloudflare bill covers them and the app
// holds no AI company's key. To add or swap one: a row here, a row in
// ai_providers (a migration), and, for a new company, its name on the privacy
// and subprocessor pages. Plain TypeScript, so node's tests load it.

export const PROVIDER_IDS = ['cloudflare', 'haiku', 'luna'] as const;
export type ProviderId = (typeof PROVIDER_IDS)[number];

export const isProviderId = (value: unknown): value is ProviderId =>
  (PROVIDER_IDS as readonly unknown[]).includes(value);

/** US dollars for a million tokens. */
export interface Prices {
  in: number;
  /** Words sent again that the AI still had. */
  cached: number;
  /** Words the AI was asked to keep for the next call. */
  kept: number;
  out: number;
}

export interface Provider {
  id: ProviderId;
  /** As the team's screen names it. */
  name: string;
  /** Who answers, for the privacy words and the team's screen. */
  company: string;
  /** The AI binding's name for it. */
  model: string;
  /** How it's talked to (chat.ts). */
  speaks: 'chat' | 'messages';
  prices: Prices;
  /** Paid from AI Gateway credit, which a person loads in Cloudflare. */
  needsCredit: boolean;
}

/** Prices read on Cloudflare's pages, 1 Jan 2027. */
export const PROVIDERS: Readonly<Record<ProviderId, Provider>> = {
  cloudflare: {
    id: 'cloudflare',
    name: 'Cloudflare’s AI (Gemma 4)',
    company: 'Cloudflare',
    model: '@cf/google/gemma-4-26b-a4b-it',
    speaks: 'chat',
    prices: { in: 0.1, cached: 0.1, kept: 0.1, out: 0.3 },
    needsCredit: false,
  },
  haiku: {
    id: 'haiku',
    name: 'Claude Haiku 5.5',
    company: 'Anthropic',
    model: 'anthropic/claude-haiku-5.5',
    speaks: 'messages',
    prices: { in: 0.1, cached: 0.01, kept: 0.125, out: 0.5 },
    needsCredit: true,
  },
  luna: {
    id: 'luna',
    name: 'OpenAI GPT-6 Luna',
    company: 'OpenAI',
    model: 'openai/gpt-6-luna',
    speaks: 'chat',
    prices: { in: 0.1, cached: 0.01, kept: 0.125, out: 0.5 },
    needsCredit: true,
  },
};

/** What a call used. `in` leaves out what was cached or kept. */
export interface Used {
  in: number;
  cached: number;
  kept: number;
  out: number;
}

export const NOTHING_USED: Used = { in: 0, cached: 0, kept: 0, out: 0 };

export const addUsed = (a: Used, b: Used): Used => ({
  in: a.in + b.in,
  cached: a.cached + b.cached,
  kept: a.kept + b.kept,
  out: a.out + b.out,
});

/**
 * What it cost, in millionths of a US dollar: a dollar for a million tokens
 * is one of them a token. Rounded up, so a small call is never free.
 */
export function costMicros(id: ProviderId, used: Used): number {
  const { prices } = PROVIDERS[id];
  const cost =
    used.in * prices.in +
    used.cached * prices.cached +
    used.kept * prices.kept +
    used.out * prices.out;
  // Past the cent of a cent, floating point would round 3.0000001 up to 4.
  return Math.ceil(Number(cost.toFixed(6)));
}
