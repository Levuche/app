// Links for your bios (#462): each place's address and the custom row's
// cleaning. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { channelOf, utmOf } from '../../sites/src/stats.ts';
import { BIO_PLACES, bioAddress, bioTag, bioTagProblem } from './bio-links.ts';
import { markedAddress } from './visit-marks.ts';

test('each place gets its own tagged address, which Stats reads back', () => {
  const built = Object.fromEntries(
    BIO_PLACES.map((place) => [
      place.id,
      bioAddress('maya.levuche.page', place),
    ])
  );
  assert.deepEqual(built, {
    instagram: 'https://maya.levuche.page/?utm_source=instagram&utm_medium=bio',
    tiktok: 'https://maya.levuche.page/?utm_source=tiktok&utm_medium=bio',
    youtube: 'https://maya.levuche.page/?utm_source=youtube&utm_medium=bio',
    threads: 'https://maya.levuche.page/?utm_source=threads&utm_medium=bio',
    x: 'https://maya.levuche.page/?utm_source=x&utm_medium=bio',
    linkedin: 'https://maya.levuche.page/?utm_source=linkedin&utm_medium=bio',
    facebook: 'https://maya.levuche.page/?utm_source=facebook&utm_medium=bio',
    email:
      'https://maya.levuche.page/?utm_source=email_signature&utm_medium=email',
    print: 'https://maya.levuche.page/?utm_source=qr&utm_medium=print',
  });
  // The Worker reads each one as the channel it's for.
  const channels = Object.fromEntries(
    Object.entries(built).map(([id, href]) => {
      const utm = utmOf(new URL(href));
      return [
        id,
        channelOf({
          ownHost: 'maya.levuche.page',
          referrerHost: '',
          utmSource: utm.utm_source,
          utmMedium: utm.utm_medium,
          app: '',
          via: '',
        }),
      ];
    })
  );
  assert.deepEqual(channels, {
    instagram: 'instagram',
    tiktok: 'tiktok',
    youtube: 'youtube',
    threads: 'threads',
    x: 'x',
    linkedin: 'linkedin',
    facebook: 'facebook',
    email: 'email',
    print: 'qr',
  });
  // Its QR code holds the same address with the scan marker.
  assert.equal(
    markedAddress(built.instagram, 'qr'),
    'https://maya.levuche.page/?utm_source=instagram&utm_medium=bio&lv=qr'
  );
});

test('typed tags are cleaned as Stats keeps them; ids are refused', () => {
  assert.equal(
    bioAddress('maya.levuche.page', {
      source: '  News Letter ',
      medium: 'Email',
      campaign: 'Spring <Sale>!',
    }),
    'https://maya.levuche.page/?utm_source=news_letter&utm_medium=email&utm_campaign=spring_sale'
  );
  assert.equal(
    bioAddress('https://maya.levuche.page/shop', {
      source: 'podcast',
      medium: '',
    }),
    'https://maya.levuche.page/shop?utm_source=podcast'
  );
  assert.equal(bioTag('maya@example.com'), '');
  assert.equal(bioTag('0123456789abcdef0123'), '');
  assert.match(bioTagProblem('maya@example.com'), /email address or an id/);
  assert.equal(bioTagProblem('spring'), '');
  assert.equal(bioTagProblem(''), '');
});
