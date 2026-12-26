// The app's Stats screens read the visits the sites Worker writes, so each
// environment's two wrangler.jsonc files must name the same dataset. Dev's
// app once read production's, and every dev site had "No visits yet".
// Run with `npm test`.
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { unstable_readConfig } from 'wrangler';

/** What the readers fall back to (src/lib/page-stats-env.ts, sites/src/worker.ts). */
const DEFAULT = 'levuche_page_stats';

const readsFrom = (vars: Record<string, unknown>) =>
  vars.PAGE_STATS_DATASET ?? DEFAULT;

for (const env of [undefined, 'dev'])
  test(`Stats reads the dataset the sites Worker writes (${env ?? 'production'})`, () => {
    const app = unstable_readConfig({ config: resolve('wrangler.jsonc'), env });
    const sites = unstable_readConfig({
      config: resolve('sites/wrangler.jsonc'),
      env,
    });
    const written = sites.analytics_engine_datasets.find(
      ({ binding }) => binding === 'PAGE_STATS'
    )?.dataset;
    assert.ok(written);
    assert.equal(readsFrom(app.vars), written);
    assert.equal(readsFrom(sites.vars), written);
  });
