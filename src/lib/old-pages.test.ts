// Old pages draw exactly as before free fonts (app#1140): every page in
// old-pages.ts, drawn now, matches its fingerprint in
// old-pages.snapshot.json, drawn by the app before free fonts. Run with
// `npm test`.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import '../test/load-ui.ts';

const { oldPageFingerprints } = await import('./old-pages.ts');
const { pageTheme } = await import('./page-fonts.ts');

const before: Record<string, string> = JSON.parse(
  readFileSync(new URL('./old-pages.snapshot.json', import.meta.url), 'utf8')
);

test('every old page draws exactly as it did before free fonts', () => {
  const now = oldPageFingerprints((page, sections) =>
    pageTheme(page, sections)
  );
  assert.ok(Object.keys(before).length > 300, 'the snapshot has the pages');
  const changed = Object.keys(before).filter(
    (name) => now[name] !== before[name]
  );
  assert.deepEqual(
    changed,
    [],
    `these draw differently now: ${changed.join(', ')}`
  );
  assert.deepEqual(Object.keys(now).sort(), Object.keys(before).sort());
});
