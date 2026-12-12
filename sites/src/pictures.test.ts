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
  assert.deepEqual(smallerWidths(2000), [400, 800, 1200]);
  assert.deepEqual(smallerWidths(1250), [400, 800]);
  assert.deepEqual(smallerWidths(400), []);
  assert.equal(
    pictureSrcSet(src(A), 2000),
    `${src(A)}?w=400 400w, ${src(A)}?w=800 800w, ${src(A)}?w=1200 1200w, ${src(A)} 2000w`
  );
  assert.equal(pictureSrcSet(src(B), 300), '');
});

test('the picture route makes only the listed widths, smaller than the picture', () => {
  assert.equal(askedWidth('800', 2000), 800);
  assert.equal(askedWidth('1200', 1250), null);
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
    `<img src="${src(A)}" alt="Me" loading="eager" decoding="async" width="2000" height="1500" srcset="${pictureSrcSet(src(A), 2000)}" sizes="(min-width: 768px) 576px, 100vw" fetchpriority="high"/>`
  );
  assert.equal(
    tags[1],
    `<img src="${src(A)}" alt="" loading="lazy" width="2000" height="1500" srcset="${pictureSrcSet(src(A), 2000)}" sizes="(min-width: 768px) 576px, 100vw"/>`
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

test('a page beside takes its own width, and a block’s own srcset or size stays', () => {
  const html = `<main data-frame="beside"><img src="${src(A)}" alt="" width="40" height="40" loading="lazy"/><img src="${src(A)}" srcset="${src(A)} 1x" alt=""/><img src="${src(A)}" sizes="96px" alt=""/><img src="${src(A)}" alt=""/></main>`;
  const tags = [
    ...sizePictures(html, APP, sizes).matchAll(/<img\b[^>]*>/g),
  ].map((m) => m[0]);
  assert.equal(
    tags[0],
    `<img src="${src(A)}" alt="" width="40" height="40" loading="eager" srcset="${pictureSrcSet(src(A), 2000)}" sizes="40px" fetchpriority="high"/>`
  );
  assert.equal(tags[1], `<img src="${src(A)}" srcset="${src(A)} 1x" alt=""/>`);
  assert.equal(
    tags[2],
    `<img src="${src(A)}" sizes="96px" alt="" width="2000" height="1500" srcset="${pictureSrcSet(src(A), 2000)}"/>`
  );
  assert.equal(
    tags[3],
    `<img src="${src(A)}" alt="" width="2000" height="1500" srcset="${pictureSrcSet(src(A), 2000)}" sizes="(min-width: 1152px) 1152px, 100vw"/>`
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
