import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from '@playwright/test';

// Pictures of the AI chat design sample and a measure of its layout.
const OUT = join('test-results', 'help-pictures', 'ai-first');
const html = (name: string) =>
  readFileSync(join('e2e', 'ai-first', `${name}.html`), 'utf8');

test('measure', async ({ page }) => {
  mkdirSync(OUT, { recursive: true });
  await page.setViewportSize({ width: 1400, height: 1000 });
  await page.setContent(html('measure'), { waitUntil: 'networkidle' });
  const text = await page.locator('#out').textContent();
  writeFileSync(join(OUT, 'measure.txt'), text ?? 'nothing');
});

for (const [name, width] of [
  ['s1', 1272],
  ['s2', 1272],
  ['s3', 1672],
  ['s4', 1352],
] as const)
  test(name, async ({ page }) => {
    mkdirSync(OUT, { recursive: true });
    await page.setViewportSize({ width, height: 1000 });
    await page.setContent(html(name), { waitUntil: 'networkidle' });
    await page.screenshot({ path: join(OUT, `${name}.png`), fullPage: true });
  });
