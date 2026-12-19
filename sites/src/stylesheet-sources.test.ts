// The live page stylesheet only holds the classes Tailwind finds in its
// @source list (site.css), and the list is kept by hand. A file the Worker
// draws that isn't listed keeps its classes only while some other listed
// file happens to use them too, and a missing class shows only on live
// pages (#1190). This walks every file render.tsx reaches and checks each
// one that draws is in the list. Run with `npm test`.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../..');
const css = readFileSync(resolve(here, 'site.css'), 'utf8');

/** The @source paths in a stylesheet, made absolute from the sheet's folder. */
function sources(sheet: string): string[] {
  return [...sheet.matchAll(/@source\s+'([^']+)'/g)].map(([, path]) =>
    resolve(here, path)
  );
}

/** Where an import inside the repo points, or null for a package. */
function resolveImport(from: string, spec: string): string | null {
  const base = spec.startsWith('@/')
    ? resolve(root, 'src', spec.slice(2))
    : spec.startsWith('.')
      ? resolve(dirname(from), spec)
      : null;
  if (!base) return null;
  for (const ending of ['', '.tsx', '.ts', '/index.tsx', '/index.ts'])
    if (/\.(tsx?|mjs|js)$/.test(base + ending) && existsSync(base + ending))
      return base + ending;
  return null;
}

/** Every repo file the Worker's page drawing reaches, render.tsx first. */
function reached(start: string): string[] {
  const seen = new Set<string>();
  const queue = [start];
  while (queue.length) {
    const file = queue.pop()!;
    if (seen.has(file) || file.includes(`${root}/sites/generated/`)) continue;
    seen.add(file);
    const text = readFileSync(file, 'utf8');
    for (const [, spec] of text.matchAll(
      /(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g
    )) {
      const next = resolveImport(file, spec);
      if (next) queue.push(next);
    }
  }
  return [...seen];
}

/**
 * A file draws on the page if it names classes. The share picture is drawn
 * with inline styles into a PNG, so it needs nothing from the sheet.
 */
const draws = (file: string) => /className/.test(readFileSync(file, 'utf8'));

/** The drawing files that no @source line covers, as repo paths. */
function missingSources(sheet: string, files: string[]): string[] {
  const listed = sources(sheet);
  return files
    .filter(draws)
    .filter(
      (file) =>
        !listed.some(
          (path) => file === path || file.startsWith(path.replace(/\/?$/, '/'))
        )
    )
    .map((file) => relative(root, file))
    .sort();
}

const drawn = reached(resolve(here, 'render.tsx'));

test('every file the live page draws is in the stylesheet’s @source list', () => {
  assert.deepEqual(missingSources(css, drawn), []);
});

test('the walk reaches the buy and order pages and the seller’s contact lines', () => {
  const paths = drawn.map((file) => relative(root, file));
  for (const file of [
    'src/components/order-view.tsx',
    'src/components/buy-view.tsx',
    'src/components/seller-contact-lines.tsx',
  ])
    assert.ok(paths.includes(file), `${file} is reached from render.tsx`);
});

test('taking a file out of the list makes the check fail', () => {
  const without = css.replace(
    /@source '\.\.\/\.\.\/src\/components\/order-view\.tsx';\n/,
    ''
  );
  assert.notEqual(without, css, 'site.css lists order-view.tsx');
  assert.deepEqual(missingSources(without, drawn), [
    'src/components/order-view.tsx',
  ]);
});
