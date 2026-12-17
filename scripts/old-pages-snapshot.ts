/*
 * Draws src/lib/old-pages.snapshot.json (app#1140): the fingerprints of old
 * pages, drawn by this copy of the app. Run it only in a copy from before a
 * change to how pages draw, so the snapshot keeps meaning "as before":
 *
 *   node scripts/old-pages-snapshot.ts
 */
import { writeFileSync } from 'node:fs';
import '../src/test/load-ui.ts';

const { oldPageFingerprints } = await import('../src/lib/old-pages.ts');
const { designTheme } = await import('../src/lib/design.ts');
const found = oldPageFingerprints((page) => designTheme(page));
writeFileSync(
  new URL('../src/lib/old-pages.snapshot.json', import.meta.url),
  JSON.stringify(found, null, 2) + '\n'
);
console.log(`${Object.keys(found).length} old pages drawn`);
