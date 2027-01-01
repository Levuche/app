// Builds the lesson player's files (docs/COURSES.md, "The player") into
// sites/generated/player.json, which the sites Worker serves at
// play.levuche.page: our script and styles (sites/src/player/), and hls.js
// with its worker, unchanged but for a line that names it. Each file's name
// has a hash of what's in it, so a browser may keep it for good. Run by
// `npm run sites:player`, before the Worker is built.
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

const ours = async (file) =>
  (
    await build({
      entryPoints: [join(here, 'src/player', file)],
      bundle: true,
      minify: true,
      write: false,
      format: 'iife',
      // The browsers hls.js itself and our pages' styles still serve.
      target: ['chrome111', 'firefox115', 'safari16.4'],
      legalComments: 'none',
    })
  ).outputFiles[0].text;

const { version } = require('hls.js/package.json');
const theirs = async (file) =>
  `/*! hls.js ${version}, Apache License 2.0, github.com/video-dev/hls.js */\n${(
    await readFile(require.resolve(`hls.js/dist/${file}`), 'utf8')
  ).replace(/\n?\/\/# sourceMappingURL=\S+\s*$/, '\n')}`;

const named = (name, ending, text) => ({
  name: `${name}-${createHash('sha256').update(text).digest('hex').slice(0, 12)}.${ending}`,
  text,
});

const files = {
  script: named('player', 'js', await ours('player.ts')),
  style: named('player', 'css', await ours('player.css')),
  hls: named('hls', 'js', await theirs('hls.min.js')),
  worker: named('hls-worker', 'js', await theirs('hls.worker.js')),
};
// An inline worker or eval would need looser rules than the page has.
if (/\beval\(|new Function\(/.test(files.script.text))
  throw new Error('build-player: the script runs text as code');

await mkdir(join(here, 'generated'), { recursive: true });
await writeFile(join(here, 'generated/player.json'), JSON.stringify(files));
for (const { name, text } of Object.values(files))
  console.log(`${name}: ${(text.length / 1024).toFixed(1)} KB`);
