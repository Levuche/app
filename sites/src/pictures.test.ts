// Picture sizes on creator pages (#24): which <img> tags get a width,
// height and srcset, and which are left alone. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  askedWidth,
  copyType,
  pictureSrcSet,
  smallerWidths,
} from '../../src/lib/picture-sizes.ts';
import { pictureIds, pictureSizes, sizePictures } from './pictures.ts';

const APP = 'https://app.levuche.com';
const A = '0b6e2f5c-1a2b-4c3d-8e9f-0a1b2c3d4e5f';
const B = '7c8d9e0f-2b3c-4d5e-9f0a-1b2c3d4e5f60';
const src = (id: string) => `${APP}/files/${id}`;

const page = (body: string) =>
  `<!DOCTYPE html><html><head><style>main{background:url("${src(B)}")}</style></head><body><main data-frame="column">${body}</main></body></html>`;

const sizes = new Map([
  [A, { width: 2000, height: 1500 }],
  [B, { width: 300, height: 300 }],
]);

test('the widths a picture is offered at are smaller than it by a fair share', () => {
  assert.deepEqual(smallerWidths(2000), [400, 800]);
  assert.deepEqual(smallerWidths(900), [400]);
  assert.deepEqual(smallerWidths(400), []);
  assert.equal(
    pictureSrcSet(src(A), 2000),
    `${src(A)}?w=400 400w, ${src(A)}?w=800 800w, ${src(A)} 2000w`
  );
  assert.equal(pictureSrcSet(src(B), 300), '');
});

test('the picture route makes only the listed widths, smaller than the picture', () => {
  assert.equal(askedWidth('800', 2000), 800);
  assert.equal(askedWidth('800', 900), null);
  assert.equal(askedWidth('1200', 2000), null);
  assert.equal(askedWidth('500', 2000), null);
  assert.equal(askedWidth('800abc', 2000), null);
  assert.equal(askedWidth(null, 2000), null);
});

test('a copy is AVIF or WebP where the browser takes them', () => {
  assert.equal(
    copyType('image/avif,image/webp,*/*', 'image/png'),
    'image/avif'
  );
  assert.equal(copyType('image/webp,*/*', 'image/jpeg'), 'image/webp');
  assert.equal(copyType('*/*', 'image/png'), 'image/png');
  assert.equal(copyType(null, 'image/jpeg'), 'image/jpeg');
});

test('uploaded pictures drawn as <img> are found once each', () => {
  const html = page(
    `<img src="${src(A)}" alt="" loading="lazy" decoding="async"/><img src="${src(A)}" alt=""/><img src="https://elsewhere.example/x.jpg" alt=""/><img src="${APP}/files/not-an-id" alt=""/>`
  );
  // The background picture (B) is CSS, not an <img>.
  assert.deepEqual(pictureIds(html, APP), [A]);
});

test('each uploaded picture gets its size and srcset; the first loads at once', () => {
  const html = page(
    `<img src="${src(A)}" alt="Me" loading="lazy" decoding="async"/><p>Hi</p><img src="${src(A)}" alt="" loading="lazy"/><img src="${src(B)}" alt="" loading="lazy"/>`
  );
  const out = sizePictures(html, APP, sizes);
  const tags = [...out.matchAll(/<img\b[^>]*>/g)].map((m) => m[0]);
  assert.equal(
    tags[0],
    `<img src="${src(A)}" alt="Me" loading="eager" decoding="async" width="2000" height="1500" srcset="${pictureSrcSet(src(A), 2000)}" sizes="(min-width: 768px) 576px, (min-width: 420px) 420px, 100vw" fetchpriority="high"/>`
  );
  assert.equal(
    tags[1],
    `<img src="${src(A)}" alt="" loading="lazy" width="2000" height="1500" srcset="${pictureSrcSet(src(A), 2000)}" sizes="(min-width: 768px) 576px, (min-width: 420px) 420px, 100vw"/>`
  );
  // Too small for copies: only its size.
  assert.equal(
    tags[2],
    `<img src="${src(B)}" alt="" loading="lazy" width="300" height="300"/>`
  );
  // Everything else is as it was.
  assert.equal(
    out.replace(/<img\b[^>]*>/g, ''),
    html.replace(/<img\b[^>]*>/g, '')
  );
});

test('a small picture doesn’t load first, and a block’s own srcset or size stays', () => {
  const html = `<main data-frame="beside"><img src="${src(A)}" alt="" width="40" height="40" loading="lazy"/><img src="${src(A)}" srcset="${src(A)} 1x" alt=""/><img src="${src(A)}" sizes="96px" alt="" loading="lazy"/><img src="${src(A)}" alt=""/></main>`;
  const tags = [
    ...sizePictures(html, APP, sizes).matchAll(/<img\b[^>]*>/g),
  ].map((m) => m[0]);
  // A profile photo drawn at 40 px gets copies near that, and stays lazy.
  assert.equal(
    tags[0],
    `<img src="${src(A)}" alt="" width="40" height="40" loading="lazy" srcset="${pictureSrcSet(src(A), 2000)}" sizes="40px"/>`
  );
  assert.equal(tags[1], `<img src="${src(A)}" srcset="${src(A)} 1x" alt=""/>`);
  // The first large picture loads at once.
  assert.equal(
    tags[2],
    `<img src="${src(A)}" sizes="96px" alt="" loading="eager" width="2000" height="1500" srcset="${pictureSrcSet(src(A), 2000)}" fetchpriority="high"/>`
  );
  assert.equal(
    tags[3],
    `<img src="${src(A)}" alt="" width="2000" height="1500" srcset="${pictureSrcSet(src(A), 2000)}" sizes="(min-width: 1152px) 1152px, 100vw"/>`
  );
});

test('a picture takes its block’s share of the page grid, and of its list', () => {
  const cell = (p: number, t: number, d: number) =>
    `<div data-grid-block="b${p}${t}${d}" class="x" style="--grid-p-col:1 / span ${p};--grid-p-row:1 / span 3;--grid-t-col:5 / span ${t};--grid-t-row:1 / span 3;--grid-d-col:5 / span ${d};--grid-d-row:1 / span 3">`;
  const html = `<main data-frame="beside"><div data-site-grid="">${cell(10, 6, 6)}<figure><img src="${src(A)}" alt=""/></figure></div>${cell(10, 6, 6)}<div data-block="image-grid"><ul data-items="grid" style="--items-phone:3;--items-tablet:3;--items-computer:3;--items-min:min(100%, 5rem)"><li><img src="${src(A)}" alt=""/></li></ul></div></div>${cell(10, 10, 5)}<div data-items-frame=""><div role="region" data-items-track="" style="--items-phone:2;--items-tablet:2;--items-computer:4"><ul data-items="carousel"><li><img src="${src(A)}" alt=""/></li></ul></div></div><p><img src="${src(A)}" alt=""/></p></div></div></main><footer><img src="${src(A)}" alt=""/></footer>`;
  const shown = [
    ...sizePictures(html, APP, sizes).matchAll(/\ssizes="([^"]*)"/g),
  ].map((m) => m[1]);
  assert.deepEqual(shown, [
    // Six of ten columns from a tablet up, the whole screen on a phone.
    '(min-width: 1152px) 685px, (min-width: 768px) calc(60vw - 6px), 100vw',
    // The same block width, three pictures to a row.
    '(min-width: 1152px) 228px, (min-width: 768px) calc(20vw - 2px), 33.33vw',
    // A swipe row of 4 on a computer, 2 below, in a block of 5 then 10 columns:
    // the grid and the row switch at the same width since ui 0.30.0 (#1189).
    '(min-width: 1152px) 142px, (min-width: 1024px) calc(12.5vw - 2px), 50vw',
    // Past the list, back to the block's own width.
    '(min-width: 1152px) 568px, (min-width: 1024px) calc(50vw - 8px), 100vw',
    // Outside the page's grid.
    '(min-width: 1152px) 1152px, 100vw',
  ]);
});

test('a column page takes the column, or the theme’s width', () => {
  const html = `<div data-site="" style="--site-page-width:40rem"><main data-frame="column"><img src="${src(A)}" alt=""/></main></div>`;
  assert.match(
    sizePictures(html, APP, sizes),
    /sizes="\(min-width: 640px\) 640px, 100vw"/
  );
});

test('a page whose sizes are unknown is left as it is', () => {
  const html = page(`<img src="${src(A)}" alt="" loading="lazy"/>`);
  assert.equal(sizePictures(html, APP, new Map()), html);
});

test('sizes are read in one query, and a database that fails reads none', async () => {
  const asked: unknown[][] = [];
  const db = {
    prepare(sql: string) {
      assert.match(
        sql,
        /SELECT id, width, height FROM files WHERE id IN \(\?1, \?2\)/
      );
      return {
        bind(...values: unknown[]) {
          asked.push(values);
          return {
            all: async () => ({
              results: [{ id: A, width: 2000, height: 1500 }],
            }),
          };
        },
      };
    },
  };
  const read = await pictureSizes(db as never, [A, B]);
  assert.deepEqual(asked, [[A, B]]);
  assert.deepEqual([...read], [[A, { width: 2000, height: 1500 }]]);

  const broken = {
    prepare() {
      throw new Error('D1 is down');
    },
  };
  const original = console.error;
  console.error = () => undefined;
  try {
    assert.equal((await pictureSizes(broken as never, [A])).size, 0);
  } finally {
    console.error = original;
  }
});
