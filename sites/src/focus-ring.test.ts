// A keyboard always shows where it is on a live page (#1179): the focus
// ring takes the text colour where the control sits, never Levuche's navy,
// which was about 1.5:1 on dark looks. WCAG 1.4.11 asks for 3:1 against
// what's around it. Run with `npm test`.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import '../../src/test/load-ui.ts';

const { contrastRatio, SITE_LOOK_NAMES, SITE_LOOKS } =
  await import('@levuche/ui');

const css = readFileSync(new URL('./site.css', import.meta.url), 'utf8');

test('the live page’s focus ring takes the text colour where it sits', () => {
  const rule = /(?:^|\n):focus-visible\s*\{([^}]*)\}/.exec(css)?.[1];
  assert.ok(rule, 'site.css has a :focus-visible rule');
  assert.match(
    rule,
    /outline:\s*2px solid var\(--site-text,\s*var\(--lv-primary\)\)/
  );
});

test('the ring is at least 3:1 on every look, light and dark, page and card', () => {
  for (const name of SITE_LOOK_NAMES)
    for (const scheme of ['light', 'dark'] as const) {
      const colors = SITE_LOOKS[name].versions[scheme];
      for (const [where, behind] of [
        ['page', colors.bg],
        ['card', colors.surface],
      ] as const) {
        const ratio = contrastRatio(colors.text ?? '', behind ?? '') ?? 0;
        assert.ok(
          ratio >= 3,
          `${name} ${scheme} ${where}: ${ratio.toFixed(2)}:1`
        );
      }
      // On an accent section the ring is the on-accent colour.
      const accent =
        contrastRatio(colors.onAccent ?? '', colors.accent ?? '') ?? 0;
      assert.ok(
        accent >= 3,
        `${name} ${scheme} accent: ${accent.toFixed(2)}:1`
      );
    }
});
