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
  await expectTips(page, include);
}

/**
 * Fails on a control people can't name by looking at it: an icon-only
 * button or link, or one whose words are hidden or cut short, with no
 * tooltip. Give it one with `Tip` from src/components/app-ui/tooltip.tsx
 * (IconButton and IconLink have one already). It also fails on a control
 * with a tooltip that doesn't show the pointer (app#929). Creators' own
 * pages are theirs to design, and Buildbase draws its own screens, so
 * they're left out.
 */
export async function expectTips(page: Page, include?: string) {
  const missing = await page.evaluate((scope) => {
    const root = scope ? document.querySelector(scope) : document.body;
    if (!root) return [];
    const controls = root.querySelectorAll<HTMLElement>(
      'button, a[href], summary, [role=button], [role=tab], [role=menuitem], [role=menuitemradio], [role=menuitemcheckbox], [data-tip]'
    );
    // Words that a sighted person can read: not sr-only, not cut to nothing.
    const readable = (control: HTMLElement) => {
      const walker = document.createTreeWalker(control, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (!node.textContent?.trim()) continue;
        let shown = true;
        for (
          let el = node.parentElement;
          el && control.contains(el);
          el = el.parentElement
        ) {
          const box = el.getBoundingClientRect();
          if (box.width <= 2 || box.height <= 2 || !el.checkVisibility()) {
            shown = false;
            break;
          }
          if (el === control) break;
        }
        if (shown) return true;
      }
      return false;
    };
    const found: string[] = [];
    for (const control of controls) {
      // Creators' pages ([data-site], from @levuche/ui's CreatorTheme) and
      // Buildbase's own screens (.saas-os-ui) aren't the app's to change.
      if (
        control.closest(
          '[data-site], [data-site-page], .saas-os-ui, [inert], [aria-hidden=true]'
        )
      )
        continue;
      if (!control.checkVisibility({ visibilityProperty: true })) continue;
      const box = control.getBoundingClientRect();
      if (box.width === 0 || box.height === 0) continue;
      const tipped =
        control.matches('[data-tip]') || !!control.querySelector('[data-tip]');
      const describe = () =>
        control.outerHTML.replace(/\s+/g, ' ').slice(0, 160);
      // A switch or box named by a label beside it is named on screen.
      const labelled = [
        ...(control.id
          ? document.querySelectorAll<HTMLElement>(
              `label[for="${CSS.escape(control.id)}"]`
            )
          : []),
        ...(control.getAttribute('aria-labelledby') ?? '')
          .split(/\s+/)
          .filter(Boolean)
          .map((id) => document.getElementById(id))
          .filter((el): el is HTMLElement => !!el),
      ].some((label) => label !== control && readable(label));
      if (!tipped && !labelled && !readable(control)) {
        found.push(`No tooltip and no words: ${describe()}`);
        continue;
      }
      if (control.matches('[data-tip]')) {
        const target = control.matches(':disabled')
          ? control
          : (control.closest<HTMLElement>('button, a[href], summary, [role]') ??
            control);
        const cursor = getComputedStyle(target).cursor;
        if (!['pointer', 'not-allowed', 'grab'].includes(cursor))
          found.push(`Tooltip without the pointer (${cursor}): ${describe()}`);
      }
    }
    return found;
  }, include ?? null);
  expect(
    missing,
    `Controls need a tooltip (Tip in src/components/app-ui/tooltip.tsx):\n${missing.join('\n')}`
  ).toEqual([]);
}
