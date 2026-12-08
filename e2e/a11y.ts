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
  // So are ones tied to scrolling (the badge folding on a creator page):
  // they only move when the page does, and never finish by themselves.
  // So are ones on what isn't drawn, such as a button inside a closed
  // <details> (Settings' rows): the browser doesn't run them until it opens,
  // and axe doesn't check what isn't shown.
  // A transition can also start a frame after the step before: focus that
  // scrolls the page moves it under the pointer, and the hover fades in a
  // section's frame bar (caught mid-fade, its name read as too faint). So
  // let two frames pass, wait, and look again until nothing is moving.
  await page.evaluate(async () => {
    const frame = () =>
      new Promise((done) => requestAnimationFrame(() => done(undefined)));
    for (let round = 0; round < 5; round += 1) {
      await frame();
      await frame();
      const moving = document.getAnimations().filter((animation) => {
        const target =
          animation.effect instanceof KeyframeEffect
            ? animation.effect.target
            : null;
        return (
          animation.playState === 'running' &&
          animation.timeline instanceof DocumentTimeline &&
          animation.effect?.getComputedTiming().endTime !== Infinity &&
          !(target && !target.checkVisibility())
        );
      });
      if (moving.length === 0) return;
      await Promise.all(
        moving.map((animation) => animation.finished.catch(() => undefined))
      );
    }
  });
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
