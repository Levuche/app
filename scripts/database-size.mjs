// The Sunday look at how big production's database is (backup.yml). Past a
// line in src/lib/backup-check.ts it names that line for the report job,
// which opens an issue. It never prints a size: the log is public.
//
//   node scripts/database-size.mjs [LEARNING_DB]
//
// The second one is the learners' database (docs/COURSES.md), whose id
// scripts/learning-database.mjs fills in first; not made yet is no fault.
//
// Needs CLOUDFLARE_API_TOKEN with D1 read, and CLOUDFLARE_ACCOUNT_ID. Asks
// Cloudflare itself: `wrangler d1 info` also reads the account's analytics,
// which that right doesn't cover.
import { appendFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { unstable_readConfig } from 'wrangler';
import { sizeLinePassed } from '../src/lib/backup-check.ts';

const { CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN, GITHUB_OUTPUT } =
  process.env;
const binding = process.argv[2] ?? 'DB';
const { database_name: name, database_id: id } =
  unstable_readConfig({
    config: resolve(import.meta.dirname, '../wrangler.jsonc'),
  }).d1_databases.find((db) => db.binding === binding) ?? {};
if (!id && binding !== 'DB') {
  console.log(`${binding}: not made yet`);
  process.exit(0);
}

let size;
try {
  const answer = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${CLOUDFLARE_ACCOUNT_ID}/d1/database/${id}`,
    {
      headers: { authorization: `Bearer ${CLOUDFLARE_API_TOKEN}` },
      signal: AbortSignal.timeout(30_000),
    }
  );
  if (answer.ok) size = (await answer.json()).result?.file_size;
} catch {
  // Said below: a size nobody could read is a check that wasn't made.
}
if (typeof size !== 'number') {
  console.log(`::error::${name}: couldn't read the size`);
  process.exit(1);
}
const passed = sizeLinePassed(size);
if (passed && GITHUB_OUTPUT)
  appendFileSync(GITHUB_OUTPUT, `passed=${passed}\n`);
console.log(
  `${name}: size read, ${passed ? `past ${passed}` : 'below every line'}`
);
