/*
 * When a course is finished, as a creator picks it: one of four ways, and
 * maybe some lessons beside it. The rules underneath are a list that must all
 * hold (words.ts, FinishRule).
 */
import type { FinishRule } from '../words.ts';

export type FinishWay = 'all' | 'percent' | 'named' | 'none';
export interface Finish {
  way: FinishWay;
  percent: number;
  /** For `named`, and beside `all` and `percent`. */
  items: string[];
}
export const PERCENT_START = 80;

/** Null: written by a newer app, and not to be drawn as something else. */
export function finishOf(rules: readonly FinishRule[]): Finish | null {
  const find = <T extends FinishRule['t']>(t: T) =>
    rules.filter((one): one is Extract<FinishRule, { t: T }> => one.t === t);
  const named = find('named_items');
  const [percent, ...more] = find('percent_required');
  const others = rules.filter(
    (one) =>
      !['named_items', 'percent_required', 'all_required', 'none'].includes(
        one.t
      )
  );
  // Two shares, or a word this app doesn't know: only as a whole list.
  if (others.length || more.length || !rules.length) return null;
  const items = [...new Set(named.flatMap((one) => one.items))];
  if (find('none').length)
    return { way: 'none', percent: PERCENT_START, items: [] };
  if (percent) return { way: 'percent', percent: percent.percent, items };
  return {
    way: find('all_required').length ? 'all' : 'named',
    percent: PERCENT_START,
    items,
  };
}

export function rulesOf({ way, percent, items }: Finish): FinishRule[] {
  if (way === 'none') return [{ t: 'none' }];
  const named: FinishRule[] =
    items.length || way === 'named' ? [{ t: 'named_items', items }] : [];
  return way === 'named'
    ? named
    : [
        way === 'percent'
          ? { t: 'percent_required', percent }
          : { t: 'all_required' },
        ...named,
      ];
}
