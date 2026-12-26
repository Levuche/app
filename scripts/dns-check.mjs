// The nightly check of our DNS records and of when our domain names end
// (#1537, nightly.yml). The list and the rules are in src/lib/dns-check.ts.
//
//   node scripts/dns-check.mjs
//
// Needs no token: it asks a public DNS-over-HTTPS resolver, Cloudflare's
// published address ranges and each registry's RDAP server. It prints every
// record it saw (all public in DNS anyway; for a TXT name only the SPF or
// DMARC line, never a verification token), so a row that isn't pinned yet
// can be filled from a run. Exits 1 on a problem. A domain ending within
// WARN_DAYS is written to GITHUB_OUTPUT as `warning` for the report job.
import { appendFileSync } from 'node:fs';
import { reportLines, runDnsCheck } from '../src/lib/dns-check.ts';

const { GITHUB_OUTPUT, GITHUB_STEP_SUMMARY } = process.env;

const report = await runDnsCheck({ fetchImpl: fetch, now: new Date() });
const lines = reportLines(report);

console.log('What DNS and the registries answered:');
for (const line of lines) console.log(`  ${line}`);
for (const warning of report.warnings) console.log(`::warning::${warning}`);
for (const problem of report.problems) console.log(`::error::${problem}`);

if (GITHUB_STEP_SUMMARY) {
  const summary = [
    '## DNS and domain names',
    '',
    ...(report.problems.length
      ? ['**Problems**', '', ...report.problems.map((one) => `- ${one}`), '']
      : []),
    ...(report.warnings.length
      ? ['**Warnings**', '', ...report.warnings.map((one) => `- ${one}`), '']
      : []),
    '**Seen**',
    '',
    ...lines.map((line) => `- \`${line}\``),
    '',
  ];
  appendFileSync(GITHUB_STEP_SUMMARY, `${summary.join('\n')}\n`);
}
if (report.warnings.length && GITHUB_OUTPUT)
  appendFileSync(
    GITHUB_OUTPUT,
    `warning=${report.warnings.join(' ').replace(/[\r\n]/g, ' ')}\n`
  );

console.log(
  report.problems.length
    ? `${report.problems.length} problem(s): see the errors above.`
    : 'Every pinned record matches, and no domain name ends within 30 days.'
);
process.exit(report.problems.length ? 1 : 0);
