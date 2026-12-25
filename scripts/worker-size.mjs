// Fails when the app Worker has grown past what starts quickly (ci.yml):
//
//   node scripts/worker-size.mjs <wrangler's output>
//
// Cloudflare reads the whole Worker again each time it starts a copy, so
// its size is time every creator now and then waits for (docs/DEPLOY.md,
// "What the Worker loads"). Reads the "Total Upload" line that
// `wrangler deploy --dry-run` prints.
import { readFileSync } from 'node:fs';

/** About a third above its size in December 2026 (28 MiB). */
const MOST_MIB = 36;

const said = readFileSync(process.argv[2], 'utf8');
const kib = /Total Upload:\s*([\d.]+) KiB/.exec(said)?.[1];
if (!kib) {
  console.error('::error::Wrangler printed no "Total Upload" line to read.');
  process.exit(1);
}
const mib = Number(kib) / 1024;
if (mib > MOST_MIB) {
  console.error(
    `::error::The app Worker is ${mib.toFixed(1)} MiB, past the ${MOST_MIB} MiB it may be. Every start of it gets slower: see docs/DEPLOY.md, "What the Worker loads".`
  );
  process.exit(1);
}
console.log(`The app Worker is ${mib.toFixed(1)} of ${MOST_MIB} MiB.`);
