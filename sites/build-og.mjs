// Copies the picture drawer that ships inside Next.js (@vercel/og's edge
// build: satori, resvg and their WebAssembly) into sites/generated/og/, for
// the sites Worker's sharing pictures (#7). No package of its own is added:
// it's the same code `next/og` runs in the app.
//
// One change is made on the way. The library loads its fallback font with
// fetch(new URL('./Geist-Regular.ttf', import.meta.url)), which a Worker
// can't do, so the font is imported as a binary module instead (Wrangler
// bundles *.bin as data). If Next changes that line, this script stops
// rather than build a Worker whose pictures fail. Run by `npm run sites:og`,
// before the Worker is built.
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const from = dirname(
  require.resolve('next/dist/compiled/@vercel/og/index.edge.js')
);
const to = join(here, 'generated/og');

const FONT = 'Geist-Regular.ttf';
const FETCH =
  /fetch\(\s*new URL\(\s*"\.\/Geist-Regular\.ttf",\s*import\.meta\.url\s*\)\s*\)\.then\(\s*\(res\) => res\.arrayBuffer\(\)\s*\)/;

let code = await readFile(join(from, 'index.edge.js'), 'utf8');
if (!FETCH.test(code))
  throw new Error(
    'build-og: @vercel/og no longer loads its font the way this script expects. Update sites/build-og.mjs for the new Next.js.'
  );
code = `import fallback_font_data from "./${FONT}.bin";\n${code.replace(
  FETCH,
  'Promise.resolve(fallback_font_data)'
)}`;
if (code.includes('import.meta.url'))
  throw new Error(
    'build-og: @vercel/og reads another file by import.meta.url. Update sites/build-og.mjs for the new Next.js.'
  );

await mkdir(to, { recursive: true });
await writeFile(join(to, 'index.edge.js'), code);
await copyFile(join(from, 'resvg.wasm'), join(to, 'resvg.wasm'));
await copyFile(join(from, 'yoga.wasm'), join(to, 'yoga.wasm'));
await copyFile(join(from, FONT), join(to, `${FONT}.bin`));
console.log('sites/generated/og: the picture drawer is ready');
