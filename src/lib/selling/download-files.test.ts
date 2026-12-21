// Files for a download product (#779): the series the app names, the file
// benefit it adds and which products take files. Run with `npm test`.
// Every id and title is made up.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  crossedPrice,
  DOWNLOAD_TYPE,
  downloadProducts,
  FILE_TYPES,
  fileTypeFor,
  FILES_BENEFIT_ID,
  filesSeriesOf,
  formTypeOf,
  FREE_DOWNLOAD_TYPE,
  givesFiles,
  newestFirst,
  priceModesOf,
  typeTakesMode,
  hasUnlistedFiles,
  nextFilesLook,
  seriesFor,
  withFiles,
} from './download-files.ts';

const ITEM = '000000000000000000000001';

test('each product gets its own series, within what Buildbase takes', () => {
  assert.equal(seriesFor(ITEM), `levuche-${ITEM}`);
  assert.notEqual(seriesFor(ITEM), seriesFor('000000000000000000000002'));
  assert.ok((seriesFor(ITEM) ?? '').length <= 64);
  assert.equal(seriesFor(''), null);
  assert.equal(seriesFor('../other'), null);
  assert.equal(seriesFor('x'.repeat(60)), null);
});

test('an item gives files only through a file benefit naming a series', () => {
  assert.equal(filesSeriesOf({ benefits: [] }), null);
  assert.equal(
    filesSeriesOf({ benefits: [{ id: 'm', kind: 'message', text: 'Hi' }] }),
    null
  );
  assert.equal(
    filesSeriesOf({ benefits: [{ id: 'f', kind: 'file', seriesId: '' }] }),
    null
  );
  assert.equal(
    filesSeriesOf({
      benefits: [
        { id: 'm', kind: 'message', text: 'Hi' },
        { id: 'f', kind: 'file', seriesId: 'made-up-series' },
      ],
    }),
    'made-up-series'
  );
  assert.equal(filesSeriesOf(null), null);
  assert.equal(filesSeriesOf({ benefits: 'no' }), null);
});

test('adding files keeps what the item had and gives every buyer each release', () => {
  const draft = {
    title: 'Made-up wallpapers',
    slug: 'made-up-wallpapers',
    variants: [{ id: 'default', prices: [], stock: { mode: 'none' } }],
    benefits: [{ id: 'm', kind: 'message', title: 'Thanks', text: 'Hi' }],
  };
  const series = seriesFor(ITEM) as string;
  const next = withFiles(draft, series, draft.title);
  assert.deepEqual(next.benefits, [
    draft.benefits[0],
    {
      id: FILES_BENEFIT_ID,
      kind: 'file',
      title: 'Made-up wallpapers',
      seriesId: series,
      updatePolicy: 'latest',
    },
  ]);
  assert.equal(next.title, draft.title);
  assert.deepEqual(next.variants, draft.variants);
  assert.equal(filesSeriesOf(next), series);
  // The draft itself is left as it was.
  assert.equal(draft.benefits.length, 1);
});

test('a variant that names its benefits names the files too', () => {
  const next = withFiles(
    {
      title: 'Made-up pack',
      slug: 'made-up-pack',
      variants: [
        { id: 'a', benefitIds: ['m'] },
        { id: 'b', benefitIds: [] },
        { id: 'c' },
      ],
      benefits: [{ id: 'm', kind: 'message', text: 'Hi' }],
    },
    'made-up-series',
    'Made-up pack'
  );
  assert.deepEqual(next.variants, [
    { id: 'a', benefitIds: ['m', FILES_BENEFIT_ID] },
    { id: 'b', benefitIds: [] },
    { id: 'c' },
  ]);
});

test('the new benefit never takes an id the item already uses', () => {
  const next = withFiles(
    {
      title: 'T',
      slug: 't',
      variants: [],
      benefits: [
        { id: FILES_BENEFIT_ID, kind: 'message', text: 'Hi' },
        {
          id: `${FILES_BENEFIT_ID}-2`,
          kind: 'link',
          url: 'https://example.com',
        },
      ],
    },
    'made-up-series',
    'T'
  );
  assert.equal(next.benefits[2]?.id, `${FILES_BENEFIT_ID}-3`);
});

test('an item that already gives files is left alone', () => {
  const draft = {
    title: 'T',
    slug: 't',
    variants: [],
    benefits: [{ id: 'f', kind: 'file', seriesId: 'theirs' }],
  };
  assert.equal(withFiles(draft, 'made-up-series', 'T'), draft);
});

test('an empty or long title still makes a benefit Buildbase takes', () => {
  type Draft = {
    title: string;
    slug: string;
    variants: never[];
    benefits?: { title?: string }[];
  };
  const bare = (): Draft => ({ title: '', slug: 'x', variants: [] });
  const empty = withFiles(bare(), 's', '  ');
  assert.equal(empty.benefits?.[0]?.title, 'Files');
  const long = withFiles(bare(), 's', 'a'.repeat(200));
  assert.equal(long.benefits?.[0]?.title?.length, 120);
});

test('only downloads that are not archived take files', () => {
  assert.deepEqual(
    downloadProducts([
      { _id: ITEM, typeKey: 'download', title: ' Pack ', status: 'draft' },
      {
        _id: '000000000000000000000002',
        typeKey: 'download',
        title: 'Old',
        status: 'archived',
      },
      {
        _id: '000000000000000000000003',
        typeKey: 'course',
        title: 'Course',
        status: 'published',
      },
      { typeKey: 'download', title: 'No id', status: 'draft' },
      null,
    ]),
    [{ id: ITEM, title: 'Pack', status: 'draft' }]
  );
});

test('a free download takes files like a download', () => {
  assert.equal(DOWNLOAD_TYPE, 'download');
  assert.equal(FREE_DOWNLOAD_TYPE, 'free-download');
  assert.deepEqual([...FILE_TYPES], ['download', 'free-download']);
  assert.equal(givesFiles('download'), true);
  assert.equal(givesFiles('free-download'), true);
  assert.equal(givesFiles('tip'), false);
  assert.equal(givesFiles(undefined), false);
  assert.deepEqual(
    downloadProducts([
      { _id: ITEM, typeKey: 'download', title: 'Pack', status: 'draft' },
      {
        _id: '000000000000000000000002',
        typeKey: 'free-download',
        title: ' Glaze chart ',
        status: 'published',
      },
      {
        _id: '000000000000000000000003',
        typeKey: 'free-download',
        title: 'Old chart',
        status: 'archived',
      },
      {
        _id: '000000000000000000000004',
        typeKey: 'tip',
        title: 'Tip',
        status: 'published',
      },
    ]),
    [
      { id: ITEM, title: 'Pack', status: 'draft' },
      {
        id: '000000000000000000000002',
        title: 'Glaze chart',
        status: 'published',
      },
    ]
  );
});

test('a free price makes a free download; a type keeps its own price modes', () => {
  assert.equal(fileTypeFor('free'), 'free-download');
  assert.equal(fileTypeFor('fixed'), 'download');
  assert.equal(fileTypeFor('pwyw'), 'download');
  assert.equal(typeTakesMode('download', 'fixed'), true);
  assert.equal(typeTakesMode('download', 'pwyw'), true);
  assert.equal(typeTakesMode('download', 'free'), false);
  assert.equal(typeTakesMode('free-download', 'free'), true);
  assert.equal(typeTakesMode('free-download', 'fixed'), false);
  assert.equal(typeTakesMode('free-download', 'pwyw'), false);
  // Other types are Buildbase's to judge.
  assert.equal(typeTakesMode('tip', 'free'), true);
});

test('the product form offers only the price modes the type takes', () => {
  const type = (key: string, modes: string[]) => ({
    key,
    name: key,
    definition: { key, pricing: { modes, currencies: ['usd'] } },
  });
  const download = type('download', ['fixed', 'pwyw', 'free']);
  assert.deepEqual(formTypeOf(download).definition.pricing.modes, [
    'fixed',
    'pwyw',
  ]);
  // Its other rules stay.
  assert.deepEqual(formTypeOf(download).definition.pricing.currencies, ['usd']);
  assert.equal(formTypeOf(download).name, 'download');
  // A free price the item already has stays, so the form still shows it.
  assert.deepEqual(formTypeOf(download, ['free']).definition.pricing.modes, [
    'fixed',
    'pwyw',
    'free',
  ]);
  // Nothing to take off: the same type back.
  const paid = type('download', ['fixed', 'pwyw']);
  assert.equal(formTypeOf(paid), paid);
  const free = type('free-download', ['free']);
  assert.equal(formTypeOf(free), free);
  assert.deepEqual(
    formTypeOf(type('free-download', ['free', 'fixed'])).definition.pricing
      .modes,
    ['free']
  );
  // A type left with no mode, or one that isn't a file type, as it is.
  const odd = type('download', ['free']);
  assert.equal(formTypeOf(odd), odd);
  const tip = type('tip', ['pwyw', 'fixed']);
  assert.equal(formTypeOf(tip), tip);
});

test('a price its type can’t take is named, so the sheet can say so', () => {
  const priced = (typeKey: string, ...modes: (string | [string, true])[]) => ({
    typeKey,
    variants: [
      {
        id: 'v',
        prices: modes.map((one, at) =>
          Array.isArray(one)
            ? { id: `p${at}`, mode: one[0], retired: true }
            : { id: `p${at}`, mode: one }
        ),
      },
    ],
  });
  assert.equal(crossedPrice(priced('download', 'fixed')), null);
  assert.equal(crossedPrice(priced('download', 'free')), 'free-download');
  assert.equal(crossedPrice(priced('free-download', 'free')), null);
  assert.equal(crossedPrice(priced('free-download', 'pwyw')), 'paid');
  // A retired price no longer counts.
  assert.equal(crossedPrice(priced('download', 'fixed', ['free', true])), null);
  assert.equal(crossedPrice(priced('tip', 'free')), null);
  assert.equal(crossedPrice(null), null);
  assert.deepEqual(priceModesOf(priced('download', 'fixed', 'pwyw', 'fixed')), [
    'fixed',
    'pwyw',
  ]);
  assert.deepEqual(priceModesOf(priced('download', ['free', true])), []);
  assert.deepEqual(priceModesOf({}), []);
});

test('two lists of products read as one, newest first', () => {
  const a = { _id: 'a', createdAt: '2026-12-01T00:00:00.000Z' };
  const b = { _id: 'b', createdAt: '2026-12-03T00:00:00.000Z' };
  const c = { _id: 'c', createdAt: '2026-12-02T00:00:00.000Z' };
  const d = { _id: 'd' };
  assert.deepEqual(
    newestFirst([
      [a, d],
      [b, c],
    ]).map((one) => one._id),
    ['b', 'c', 'a', 'd']
  );
  assert.deepEqual(newestFirst([]), []);
});

test('after a file is still being checked, looks again soon, then slower, then stops', () => {
  assert.equal(nextFilesLook(0), 5_000);
  assert.equal(nextFilesLook(11), 5_000);
  assert.equal(nextFilesLook(12), 15_000);
  assert.equal(nextFilesLook(47), 15_000);
  assert.equal(nextFilesLook(48), null);
  assert.equal(nextFilesLook(-1), null);
  assert.equal(nextFilesLook(1.5), null);
  let total = 0;
  for (let looks = 0; nextFilesLook(looks) !== null; looks++)
    total += nextFilesLook(looks) ?? 0;
  assert.ok(total <= 10 * 60_000, 'stops within about ten minutes');
});

test('opens the files again only when Buildbase holds more than the screen lists', () => {
  assert.equal(hasUnlistedFiles(3, 2), true);
  assert.equal(hasUnlistedFiles(2, 2), false);
  assert.equal(hasUnlistedFiles(1, 2), false);
  assert.equal(hasUnlistedFiles(Number.NaN, 0), false);
});
