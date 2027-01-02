// Whose turn the next request is: requests are divided by each AI's share
// (weight), as a gradual release divides visits. Counted, not drawn at
// random, so 100 requests at 50 and 50 are 50 and 50, and the costs beside
// each other on the team's screen compare like with like.
import { PROVIDER_IDS, type ProviderId } from './providers.ts';

export interface Share {
  id: ProviderId;
  weight: number;
  /** How many requests were its turn since the shares were last set. */
  turns: number;
}

/**
 * The AIs to ask, in order: first the one furthest behind its share, then
 * the others to fall back on when it can't answer. An AI at 0 is never
 * asked. Ties go to the bigger share, then the order of PROVIDER_IDS.
 */
export function inTurn(shares: readonly Share[]): ProviderId[] {
  return shares
    .filter((share) => share.weight > 0)
    .sort(
      (a, b) =>
        (a.turns + 1) / a.weight - (b.turns + 1) / b.weight ||
        b.weight - a.weight ||
        PROVIDER_IDS.indexOf(a.id) - PROVIDER_IDS.indexOf(b.id)
    )
    .map((share) => share.id);
}

/** Each AI's share of the requests in percent, as the team's screen says it. */
export function percents(
  weights: Readonly<Record<ProviderId, number>>
): Record<ProviderId, number> {
  const total = PROVIDER_IDS.reduce((sum, id) => sum + weights[id], 0);
  return Object.fromEntries(
    PROVIDER_IDS.map((id) => [
      id,
      total ? Math.round((weights[id] / total) * 1000) / 10 : 0,
    ])
  ) as Record<ProviderId, number>;
}
