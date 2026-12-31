// The error alerts read Cloudflare Issues, and a deploy turns Issues off for
// a Worker whose wrangler.jsonc doesn't ask for it (docs/DEPLOY.md, "Error
// alerts"), so each file must. Run with `npm test`.
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { unstable_readConfig } from 'wrangler';

for (const config of [
  'wrangler.jsonc',
  'sites/wrangler.jsonc',
  'pictures/wrangler.jsonc',
  'courses-checker/wrangler.jsonc',
])
  for (const env of [undefined, 'dev'])
    test(`${config} (${env ?? 'production'}) keeps Issues on and visitors' details out of the logs`, () => {
      const { observability } = unstable_readConfig({
        config: resolve(config),
        env,
      });
      assert.equal(observability?.enabled, true);
      assert.equal(observability?.issues?.enabled, true);
      assert.equal(observability?.logs?.invocation_logs, false);
    });
