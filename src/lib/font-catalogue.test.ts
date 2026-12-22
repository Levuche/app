// The free font catalogue (#1136): src/lib/font-catalogue.json is made by
// scripts/fonts/build.py from scripts/fonts/families.json. These checks
// catch a hand edit or a partial build. Run with `npm test`.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (path: string) =>
  JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));

type Face = {
  style: string;
  weight: [number, number];
  script: string;
  unicodeRange: string;
  file: string;
  bytes: number;
  stretch?: [number, number];
};
type Family = {
  id: string;
  family: string;
  category: string;
  scripts: string[];
  weights: number[];
  italic: boolean;
  variable: boolean;
  licence: string;
  licenceFile: string;
  faces: Face[];
  axes?: { tag: string; min: number; default: number; max: number }[];
  features?: string[];
  fallback?: {
    local: string;
    sizeAdjust: number;
    ascent: number;
    descent: number;
    lineGap: number;
  };
};
type Pair = {
  id: string;
  name: string;
  heading: string;
  text: string;
  script?: string;
};

const catalogue: { version: number; families: Family[]; pairs: Pair[] } = read(
  './font-catalogue.json'
);
const slices: { japanese: string[] } = read(
  '../../scripts/fonts/cjk-slices.json'
);
const list: {
  subsets: string[];
  families: { family: string }[];
  pairs: { id: string }[];
} = read('../../scripts/fonts/families.json');

test('every family in families.json is built, in the same order', () => {
  assert.deepEqual(
    catalogue.families.map((f) => f.family),
    list.families.map((f) => f.family)
  );
  assert.ok(catalogue.families.length >= 50, 'about 60 families');
});

test('each family has Latin files, a free licence and sensible weights', () => {
  const categories = ['sans', 'serif', 'display', 'handwriting', 'mono'];
  for (const family of catalogue.families) {
    assert.match(family.id, /^[a-z0-9]+(-[a-z0-9]+)*$/, family.family);
    assert.ok(categories.includes(family.category), family.family);
    assert.ok(['OFL-1.1', 'Apache-2.0', 'UFL-1.0'].includes(family.licence));
    assert.equal(family.licenceFile.split('/')[0], family.id);
    assert.ok(family.scripts.includes('latin'), `${family.family}: latin`);
    assert.ok(family.weights.length > 0, family.family);
    for (const weight of family.weights) {
      assert.ok(weight >= 100 && weight <= 1000, `${family.family} ${weight}`);
    }
    for (const script of family.scripts) {
      assert.ok(list.subsets.includes(script), script);
      assert.ok(
        family.faces.some((face) => face.script === script),
        `${family.family}: a ${script} file`
      );
    }
  }
});

test('file names are content-hashed WOFF2 files under the family', () => {
  const seen = new Set<string>();
  for (const family of catalogue.families) {
    for (const face of family.faces) {
      assert.match(
        face.file,
        new RegExp(
          `^${family.id}/${family.id}-(normal|italic)-\\d+(-\\d+)?-${face.script}(-\\d+)?\\.[0-9a-f]{10}\\.woff2$`
        )
      );
      assert.ok(!seen.has(face.file), `${face.file} twice`);
      seen.add(face.file);
      assert.ok(face.weight[0] <= face.weight[1]);
      assert.match(
        face.unicodeRange,
        /^U\+[0-9A-F]+(-[0-9A-F]+)?(, U\+[0-9A-F]+(-[0-9A-F]+)?)*$/
      );
      assert.ok(face.bytes > 0 && face.bytes < 400_000, face.file);
    }
  }
});

test('Hindi is covered by its own families and pairs', () => {
  const hindi = catalogue.families.filter((f) =>
    f.scripts.includes('devanagari')
  );
  assert.ok(hindi.length >= 5, 'at least five Devanagari families');
  const ids = new Set(hindi.map((f) => f.id));
  const pairs = catalogue.pairs.filter((p) => p.script === 'devanagari');
  assert.ok(pairs.length >= 2);
  for (const pair of pairs) {
    assert.ok(ids.has(pair.text), `${pair.id}: text font has Devanagari`);
  }
});

test('Gujarati, Bengali, Tamil, Arabic and Japanese have families and pairs (#1153)', () => {
  for (const script of ['gujarati', 'bengali', 'tamil', 'arabic', 'japanese']) {
    const families = catalogue.families.filter((f) =>
      f.scripts.includes(script)
    );
    assert.ok(families.length >= 2, `${script}: at least two families`);
    const ids = new Set(families.map((f) => f.id));
    const pairs = catalogue.pairs.filter((p) => p.script === script);
    assert.ok(pairs.length >= 1, `${script}: a pair`);
    for (const pair of pairs) {
      assert.ok(ids.has(pair.heading), `${pair.id}: heading has ${script}`);
      assert.ok(ids.has(pair.text), `${pair.id}: text has ${script}`);
    }
  }
});

test('Japanese is cut into the slices Google Fonts uses, one file each (#1153)', () => {
  assert.ok(slices.japanese.length > 100, 'about 120 slices');
  for (const family of catalogue.families) {
    if (!family.scripts.includes('japanese')) continue;
    for (const style of new Set(family.faces.map((f) => f.style))) {
      const files = family.faces.filter(
        (f) => f.style === style && f.script === 'japanese'
      );
      // A slice the font has no letters of is left out; nearly all are kept.
      assert.ok(files.length > slices.japanese.length * 0.9, family.family);
      for (const face of files) {
        const number = Number(face.file.match(/-japanese-(\d+)\./)?.[1]);
        assert.equal(face.unicodeRange, slices.japanese[number - 1], face.file);
      }
    }
  }
});

test('width and optical size are kept, and features named, as the files have them (#472)', () => {
  const features = ['tnum', 'onum', 'smcp', 'liga', 'dlig'];
  for (const family of catalogue.families) {
    for (const axis of family.axes ?? []) {
      assert.ok(['wdth', 'opsz'].includes(axis.tag), family.family);
      assert.ok(axis.min <= axis.default && axis.default <= axis.max);
      assert.ok(
        family.variable,
        `${family.family}: axes come with a variable file`
      );
    }
    const width = family.axes?.find((axis) => axis.tag === 'wdth');
    for (const face of family.faces) {
      // A file keeps the width axis exactly when the family says it has one.
      assert.deepEqual(
        face.stretch,
        width ? [width.min, width.max] : undefined,
        face.file
      );
    }
    for (const feature of family.features ?? [])
      assert.ok(features.includes(feature), `${family.family}: ${feature}`);
  }
  const archivo = catalogue.families.find((f) => f.id === 'archivo')!;
  assert.deepEqual(
    archivo.axes?.map((axis) => axis.tag),
    ['wdth']
  );
  assert.ok(catalogue.families.some((f) => f.features?.includes('smcp')));
  // Merriweather gives up its width and optical size: its files would pass 400 KB.
  const merriweather = catalogue.families.find((f) => f.id === 'merriweather')!;
  assert.equal(merriweather.axes, undefined);
});

test('every pair names two families in the catalogue', () => {
  const ids = new Set(catalogue.families.map((f) => f.id));
  assert.equal(catalogue.pairs.length, list.pairs.length);
  for (const pair of catalogue.pairs) {
    assert.ok(ids.has(pair.heading), `${pair.id}: ${pair.heading}`);
    assert.ok(ids.has(pair.text), `${pair.id}: ${pair.text}`);
  }
  assert.equal(
    new Set(catalogue.pairs.map((p) => p.id)).size,
    list.pairs.length
  );
});

test('every family is measured for the font that stands in while it loads (#1139)', () => {
  const local = { serif: 'Times New Roman', mono: 'Courier New' } as Record<
    string,
    string
  >;
  for (const family of catalogue.families) {
    const fallback = family.fallback;
    assert.ok(fallback, `${family.family}: measured`);
    assert.equal(fallback.local, local[family.category] ?? 'Arial');
    assert.ok(
      fallback.sizeAdjust > 40 && fallback.sizeAdjust < 200,
      `${family.family}: size ${fallback.sizeAdjust}`
    );
    for (const key of ['ascent', 'descent', 'lineGap'] as const) {
      assert.ok(
        fallback[key] >= 0 && fallback[key] < 400,
        `${family.family}: ${key} ${fallback[key]}`
      );
    }
  }
  // Inter is close to Arial in width: about 7% wider.
  const inter = catalogue.families.find((f) => f.id === 'inter')!;
  assert.ok(Math.abs(inter.fallback!.sizeAdjust - 107) < 1);
});
