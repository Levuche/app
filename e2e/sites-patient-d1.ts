import type { StatsDataset } from '../sites/src/stats.ts';
import worker from '../sites/src/worker.ts';
import { groupedD1 } from '../src/test/selling-groups.ts';
import { patientD1 } from './patient-d1.mjs';

// The sites Worker as the end-to-end tests run it (playwright.config.ts):
// sites/src/worker.ts itself, with a D1 that waits its turn
// (e2e/patient-d1.mjs) and keeps selling and page tables apart
// (src/test/selling-groups.ts), and a page stats dataset that keeps what it is
// given, since wrangler dev's own Analytics Engine forgets it. The load
// test reads the totals at /_load/counts (e2e/load/visits.mjs).
type Env = Parameters<typeof worker.fetch>[1];

/** What each blob of a point is, in schema v2's order (sites/src/stats.ts). */
const BLOBS = [
  ...['kind', 'path', 'country', 'device', 'referrer', 'utm_source'],
  ...['utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'app'],
  ...['channel', 'click_id', 'key', 'block', 'host', 'target', 'label', 'by'],
];
/** Points written, by site and kind, then by each thing they carry. */
const counts: Record<string, number> = {};
const add = (key: string) => {
  counts[key] = (counts[key] ?? 0) + 1;
};

const dataset: StatsDataset = {
  writeDataPoint({ indexes, blobs = [] }) {
    const of = `${indexes?.[0]}|${blobs[0]}`;
    add(of);
    BLOBS.forEach((name, at) => {
      if (at && blobs[at]) add(`${of}|${name}=${blobs[at]}`);
    });
  },
};

const patient = (env: Env): Env => ({
  ...env,
  DB: patientD1(groupedD1(env.DB)),
  LEARNING_DB: env.LEARNING_DB && patientD1(env.LEARNING_DB),
  PAGE_STATS: dataset,
});

const patientWorker: typeof worker = {
  fetch: (request, env, ctx) =>
    new URL(request.url).pathname === '/_load/counts'
      ? Promise.resolve(Response.json(counts))
      : worker.fetch(request, patient(env), ctx),
  scheduled: (controller, env, ctx) =>
    worker.scheduled(controller, patient(env), ctx),
};

export default patientWorker;
