// A showcase link's card in a chat (22 Dec 2026). Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  cardPhoto,
  MAX_CARD_PHOTO_BYTES,
  ownPicture,
  pageContent,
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
  assert.equal(preview.card.handle, '@maya.makes');
  assert.equal(preview.card.tagline, 'I make mugs in Pune');
  assert.equal(preview.card.photo, UPLOAD);
  assert.deepEqual(preview.card.theme, { scheme: 'dark' });
  // No sharing picture of its own: the card is drawn.
  assert.equal(preview.own, null);
  // The link-button has no picture: its words are a button on the phone.
  assert.deepEqual(preview.card.pictures, []);
  assert.deepEqual(preview.card.buttons, ['Shop']);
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
    async toJpeg(_bytes, size) {
      asked.push(`toJpeg ${size.width}x${size.height ?? ''}`);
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
  assert.deepEqual(asked, ['toJpeg 400x']);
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

const P = (n: number) => `https://cdn.example/post-${n}.jpg`;

test('the phone shows the page’s own pictures, in order, with their titles', () => {
  const content = pageContent(
    [
      {
        type: 'creator-header',
        props: { name: 'Temi', avatar: P(0) },
      },
      {
        type: 'social-card',
        props: {
          avatar: P(0),
          pictures: [
            { src: P(1), alt: 'Temi talking to camera' },
            { src: P(2), alt: 'Careers in the UK' },
          ],
        },
      },
      {
        type: 'collection',
        props: {
          customCss: '[data-x] { background: url(https://evil.example/x.png) }',
          items: [
            { title: 'How I prepare for interviews', image: P(1) },
            { title: 'My *career* audit', image: P(3) },
            { title: 'Five niches', image: 'http://insecure.example/a.jpg' },
            { title: 'Saved for later', image: P(4) },
            { title: 'Too many', image: P(5) },
          ],
        },
      },
      // A form is never shown on the link, so nothing of it is drawn.
      { type: 'form-section', props: { image: P(9), label: 'Sign up' } },
      { type: 'link-list', props: { links: [{ label: 'My newsletter' }] } },
    ],
    P(0)
  );
  assert.deepEqual(content.pictures, [
    { src: P(1), title: null },
    { src: P(2), title: null },
    { src: P(3), title: 'My career audit' },
    { src: P(4), title: 'Saved for later' },
  ]);
  assert.deepEqual(content.buttons, ['My newsletter']);
  // What the link shows decides: the caller's own rule wins.
  assert.deepEqual(
    pageContent(
      [{ type: 'pack-row', props: { image: P(7) } }],
      null,
      (type) => type !== 'pack-row'
    ).pictures,
    []
  );
});

test('the page’s own sharing picture is used, and changes the address', async () => {
  const plain = await showcasePreview(
    showcase({ name: 'Maya' }),
    'abcdefghjkmn'
  );
  const own = showcase({ name: 'Maya' });
  own.draft.settings = { sharePicture: 'https://cdn.example/made-by-ai.png' };
  const withOwn = await showcasePreview(own, 'abcdefghjkmn');
  assert.equal(withOwn!.own, 'https://cdn.example/made-by-ai.png');
  assert.notEqual(withOwn!.picturePath, plain!.picturePath);
  // Only on https.
  own.draft.settings = { sharePicture: 'http://cdn.example/x.png' };
  assert.equal((await showcasePreview(own, 'abcdefghjkmn'))!.own, null);
});

test('the own picture is cut to 1200 × 630, or sent as it is without the binding', async () => {
  const { from, asked } = sources();
  assert.deepEqual(await ownPicture(UPLOAD, from), {
    bytes: JPEG,
    type: 'image/jpeg',
  });
  assert.deepEqual(asked, [`stored ${UPLOAD.slice(-36)}`, 'toJpeg 1200x630']);
  // No binding: a PNG goes as it is; a WebP can't, so the card is drawn.
  assert.deepEqual(
    await ownPicture(
      UPLOAD,
      sources({ stored: async () => PNG, toJpeg: async () => null }).from
    ),
    { bytes: PNG, type: 'image/png' }
  );
  assert.equal(
    await ownPicture(
      UPLOAD,
      sources({ stored: async () => WEBP, toJpeg: async () => null }).from
    ),
    null
  );
});
