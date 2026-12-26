// Starts the stand-in for R2 (r2-stand-in.mjs) for a test file.
import { spawn } from 'node:child_process';
import { once } from 'node:events';

/** The key pair the stand-in takes, and where a folder of buckets answers. */
export async function standInR2(root: string) {
  const child = spawn(process.execPath, ['src/test/r2-stand-in.mjs', root], {
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  const [said] = (await once(child.stdout, 'data')) as [Buffer];
  const origin = said.toString().trim();
  return {
    /** What a script needs to use the buckets in `<root>/<folder>`. */
    env: (folder: string) => ({
      CLOUDFLARE_ACCOUNT_ID: 'made-up',
      R2_ITEMS_KEY_ID: 'test-key',
      R2_ITEMS_SECRET: 'test-secret',
      R2_ITEMS_ENDPOINT: `${origin}/${folder}`,
    }),
    stop: () => void child.kill(),
  };
}
