// Share-tracking parts dropped from links copied from apps (#290). Run with
// `npm test`.
import '../test/load-ui.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cleanLink } from './clean-link.ts';
import { taggedHref } from './sharing.ts';

const { readyProps } = await import('./blocks.ts');
const { linkFromPaste } = await import('./paste-link.ts');

test('each app’s share parts are dropped', () => {
  for (const [shared, clean] of [
    [
      'https://www.instagram.com/riya.bakes?igsh=MWZ0aWhxbm5&utm_source=qr',
      'https://www.instagram.com/riya.bakes',
    ],
    [
      'https://www.threads.net/@riya.bakes?xmt=AQGz&igshid=NTc4',
      'https://www.threads.net/@riya.bakes',
    ],
    ['https://youtu.be/dQw4w9WgXcQ?si=Hk2x9', 'https://youtu.be/dQw4w9WgXcQ'],
    [
      'https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC?si=a1b2c3',
      'https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC',
    ],
    [
      'https://www.tiktok.com/@riya.bakes/video/7311?_t=8iE&_r=1&web_id=7300&sender_device=pc&is_from_webapp=1',
      'https://www.tiktok.com/@riya.bakes/video/7311',
    ],
    [
      'https://x.com/riyabakes/status/1730?s=20&t=Zq9',
      'https://x.com/riyabakes/status/1730',
    ],
    [
      'https://www.linkedin.com/posts/riya_cakes?utm_source=share&utm_medium=member_android&rcm=ACoAA',
      'https://www.linkedin.com/posts/riya_cakes',
    ],
    ['https://shop.in/cakes?fbclid=IwAR0x', 'https://shop.in/cakes'],
  ])
    assert.equal(cleanLink(shared), clean, shared);
});

test('parts a creator adds on purpose stay, as typed', () => {
  assert.equal(
    cleanLink('https://www.tiktok.com/@riya/video/1?_t=8iE&discount=SAVE,10'),
    'https://www.tiktok.com/@riya/video/1?discount=SAVE,10'
  );
  assert.equal(
    cleanLink('https://youtu.be/dQw4w9WgXcQ?si=Hk2x9&t=42'),
    'https://youtu.be/dQw4w9WgXcQ?t=42'
  );
  for (const link of [
    'https://shop.in/cakes?aff=riya',
    // On a site that isn't a known app, utm_ parts are the creator's own.
    'https://shop.in/cakes?utm_source=newsletter',
    'https://shop.in/cakes?s=20&t=1',
    'https://www.instagram.com/riya.bakes',
    'mailto:riya@example.com?subject=Cake',
    '/about?si=1',
    'not a link?si=1',
  ])
    assert.equal(cleanLink(link), link);
});

test('a cleaned link is tagged, not skipped as already tagged', () => {
  assert.equal(
    taggedHref(
      'https://www.instagram.com/riya.bakes?igsh=MWZ0&utm_source=qr',
      []
    ),
    'https://www.instagram.com/riya.bakes?utm_source=levuche&utm_medium=referral'
  );
  // The creator's own tag still wins.
  assert.equal(taggedHref('https://shop.in/?utm_source=news', []), null);
});

test('a live page’s links and a pasted link lose their share parts', () => {
  assert.deepEqual(
    readyProps('link-list', {
      links: [
        { label: 'Watch', href: 'https://youtu.be/dQw4w9WgXcQ?si=Hk2x9&t=42' },
      ],
    }).props.links,
    [{ label: 'Watch', href: 'https://youtu.be/dQw4w9WgXcQ?t=42' }]
  );
  assert.equal(
    linkFromPaste(' https://www.instagram.com/riya.bakes?igsh=MWZ0 '),
    'https://www.instagram.com/riya.bakes'
  );
});
