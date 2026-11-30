import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

/**
 * Runs axe (WCAG 2.2 A and AA rules) on the page, or on part of it, and
 * fails on serious or critical problems, such as text that is too faint to
 * read or a control with no name.
 */
export async function expectNoA11yViolations(page: Page, include?: string) {
  // The page's title can arrive just after its content; wait for it, so axe
  // checks the finished page.
  await expect(page).toHaveTitle(/\S/);
  // Let the transitions under way end, so axe measures the colours people
  // are left with, not one frame of a fade. A button that turns on fades from
  // 60% to full opacity in 150 ms (src/lib/button.ts), and axe counts
  // opacity: caught mid-fade, the sign-in button read as too faint (app#46).
  // Endless or paused animations are left alone, or this would never end.
  // So are ones on what isn't drawn, such as a button inside a closed
  // <details> (Settings' rows): the browser doesn't run them until it opens,
  // and axe doesn't check what isn't shown.
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((animation) => {
          const target =
            animation.effect instanceof KeyframeEffect
              ? animation.effect.target
              : null;
          return (
            animation.playState === 'running' &&
            animation.effect?.getComputedTiming().endTime !== Infinity &&
            !(target && !target.checkVisibility())
          );
        })
        .map((animation) => animation.finished.catch(() => undefined))
    )
  );
  let builder = new AxeBuilder({ page }).withTags([
    'wcag2a',
    'wcag2aa',
    'wcag21a',
    'wcag21aa',
    'wcag22aa',
  ]);
  if (include) builder = builder.include(include);
  const { violations } = await builder.analyze();
  const serious = violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => ({
      rule: v.id,
      help: v.help,
      nodes: v.nodes.slice(0, 5).map((n) => n.target.join(' ')),
    }));
  expect(serious, JSON.stringify(serious, null, 2)).toEqual([]);
}
