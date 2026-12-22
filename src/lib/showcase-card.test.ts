// A showcase link's card in a chat (22 Dec 2026). Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  cardPhoto,
  MAX_CARD_PHOTO_BYTES,
  photoType,
  showcasePreview,
  uploadedId,
  type CardSource,
  type PhotoSources,
} from './showcase-card.ts';
import { showcaseCardWords } from './showcase.ts';

const APP = 'https://app.levuche.com';
const UPLOAD = `${APP}/files/0b8f6a52-3c1d-4e7a-9f21-6d2c4b8a9e10`;

const showcase = (
  header: Record<string, unknown> | null,
  more: Partial<CardSource> = {}
): CardSource => ({
  handle: 'maya-makes',
  account: { platform: 'instagram', handle: 'maya.makes' },
  draft: {
    theme: { scheme: 'dark' },
    pages: [
      {
        path: '',
        blocks: [
          ...(header ? [{ type: 'creator-header', props: header }] : []),
          { type: 'link-button', props: { label: 'Shop', url: 'https://x' } },
        ],
      },
      {
        path: 'about',
        blocks: [
          {
            type: 'creator-header',
            props: { name: 'Not the home page', avatar: 'https://b/b.jpg' },
          },
        ],
      },
    ],
  },
  ...more,
});

test('the card names the creator: their handle, and the name on their page', async () => {
  const preview = await showcasePreview(
    showcase({
      name: 'Maya Makes',
      tagline: 'I make **mugs** in Pune',
      avatar: UPLOAD,
    }),
    'abcdefghjkmn'
  );
  assert.ok(preview);
  assert.equal(preview.words.title, 'A page made for @maya.makes');
  assert.equal(
    preview.words.line,
    'A page for Maya Makes, made by Levuche as a preview. Only people with this link can see it.'
  );
  assert.equal(preview.words.pictureAlt, 'The photo and name of Maya Makes');
  assert.equal(preview.card.name, 'Maya Makes');
  assert.equal(preview.card.tagline, 'I make mugs in Pune');
  assert.equal(preview.card.photo, UPLOAD);
  // The pill a live page's address goes in says who it was made for.
  assert.equal(preview.card.address, 'A page made for @maya.makes');
  assert.deepEqual(preview.card.theme, { scheme: 'dark' });
  assert.equal(preview.card.picture, undefined);
  assert.match(
    preview.picturePath,
    /^\/showcase\/abcdefghjkmn\/card\.png\?v=[0-9a-f]{16}$/
  );
});

test('a page with no name on it is named by the account', async () => {
  const preview = await showcasePreview(showcase(null), 'abcdefghjkmn');
  assert.ok(preview);
  assert.equal(preview.card.name, '@maya.makes');
  assert.equal(preview.card.photo, null);
  assert.match(preview.words.line, /^A page for @maya\.makes,/);
});

test('the picture gets a new address when what it shows changes', async () => {
  const one = await showcasePreview(
    showcase({ name: 'Maya', avatar: UPLOAD }),
    'abcdefghjkmn'
  );
  const same = await showcasePreview(
    showcase({ name: 'Maya', avatar: UPLOAD }),
    'abcdefghjkmn'
  );
  const other = await showcasePreview(
    showcase({ name: 'Maya', avatar: 'https://b/new.jpg' }),
    'abcdefghjkmn'
  );
  assert.equal(one!.picturePath, same!.picturePath);
  assert.notEqual(one!.picturePath, other!.picturePath);
});

test('a draft with no home page has no card of its own', async () => {
  const none = showcase({ name: 'Maya' });
  none.draft.pages = none.draft.pages.filter((page) => page.path !== '');
  assert.equal(await showcasePreview(none, 'abcdefghjkmn'), null);
});

test('the card words never carry more than the account and page name', () => {
  const words = showcaseCardWords(
    { platform: 'youtube', handle: 'mkbhd' },
    '  Marques\n Brownlee  '
  );
  assert.deepEqual(words, {
    name: 'Marques Brownlee',
    title: 'A page made for @mkbhd',
    line: 'A page for Marques Brownlee, made by Levuche as a preview. Only people with this link can see it.',
    pictureAlt: 'The photo and name of Marques Brownlee',
  });
  // A website is named as it is typed, with no @.
  assert.equal(
    showcaseCardWords({ platform: 'website', handle: 'maya.example.com' }, null)
      .title,
    'A page made for maya.example.com'
  );
  // A very long name is cut.
  assert.equal(
    showcaseCardWords({ platform: 'instagram', handle: 'x' }, 'x'.repeat(200))
      .name.length,
    60
  );
});

test('only pictures uploaded to the app are read from storage', () => {
  assert.equal(uploadedId(UPLOAD, APP), UPLOAD.slice(-36));
  assert.equal(uploadedId(UPLOAD, `${APP}/`), UPLOAD.slice(-36));
  assert.equal(uploadedId(`${APP}/files/../secrets`, APP), null);
  assert.equal(
    uploadedId('https://evil.example/files/' + UPLOAD.slice(-36), APP),
    null
  );
});

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]).buffer;
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]).buffer;
const WEBP = new TextEncoder().encode('RIFF....WEBPVP8 ').buffer as ArrayBuffer;

test('a photo is read as JPEG or PNG from its bytes', () => {
  assert.equal(photoType(JPEG), 'image/jpeg');
  assert.equal(photoType(PNG), 'image/png');
  assert.equal(photoType(WEBP), null);
  assert.equal(photoType(new ArrayBuffer(0)), null);
});

function sources(over: Partial<PhotoSources> = {}) {
  const asked: string[] = [];
  const from: PhotoSources = {
    appUrl: APP,
    async stored(id) {
      asked.push(`stored ${id}`);
      return JPEG;
    },
    async fetch(src) {
      asked.push(`fetch ${src}`);
      return PNG;
    },
    async toJpeg() {
      asked.push('toJpeg');
      return JPEG;
    },
    ...over,
  };
  return { from, asked };
}

test('an uploaded photo is read from storage, not fetched', async () => {
  const { from, asked } = sources();
  const photo = await cardPhoto(UPLOAD, from);
  assert.match(photo!, /^data:image\/jpeg;base64,/);
  assert.deepEqual(asked, [`stored ${UPLOAD.slice(-36)}`]);
});

test('a photo on the web is fetched, and only on https', async () => {
  const { from, asked } = sources();
  assert.match(
    (await cardPhoto('https://cdn.example/me.png', from))!,
    /^data:image\/png;base64,/
  );
  assert.equal(await cardPhoto('http://cdn.example/me.png', from), null);
  assert.equal(await cardPhoto('data:image/png;base64,AAAA', from), null);
  assert.equal(await cardPhoto(null, from), null);
  assert.deepEqual(asked, ['fetch https://cdn.example/me.png']);
});

test('a WebP photo is made a JPEG, since the drawer leaves WebP blank', async () => {
  const { from, asked } = sources({ stored: async () => WEBP });
  assert.match((await cardPhoto(UPLOAD, from))!, /^data:image\/jpeg;base64,/);
  assert.deepEqual(asked, ['toJpeg']);
});

test('a photo that can’t be read or made a JPEG draws initials instead', async () => {
  // No Images binding (a local run): a WebP can't be drawn.
  assert.equal(
    await cardPhoto(
      UPLOAD,
      sources({ stored: async () => WEBP, toJpeg: async () => null }).from
    ),
    null
  );
  // Gone from storage, or too big.
  assert.equal(
    await cardPhoto(UPLOAD, sources({ stored: async () => null }).from),
    null
  );
  assert.equal(
    await cardPhoto(
      UPLOAD,
      sources({ stored: async () => new ArrayBuffer(MAX_CARD_PHOTO_BYTES + 1) })
        .from
    ),
    null
  );
  // A fetch that fails, or a conversion that throws, never stops the card.
  assert.equal(
    await cardPhoto(
      'https://cdn.example/me.png',
      sources({
        fetch: async () => {
          throw new Error('timed out');
        },
      }).from
    ),
    null
  );
  assert.equal(
    await cardPhoto(
      UPLOAD,
      sources({
        stored: async () => WEBP,
        toJpeg: async () => {
          throw new Error('9422');
        },
      }).from
    ),
    null
  );
});
