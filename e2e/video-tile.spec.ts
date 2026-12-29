import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { d1 } from './database';
import { SITES } from './live-page';

// A video in a tile taller than its card, on a published page with even
// rows: the player has a box around it for the link under it (ui 0.32.9),
// and the video still fills the tile (sites/src/site.css).

test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'Needs a local database and the sites Worker.'
);

test.use({
  javaScriptEnabled: false,
});

const quoted = (text: string) => `'${text.replaceAll("'", "''")}'`;

test('a video fills a tile taller than its card', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'a phone keeps a video in its own shape');
  const id = `video-tile-${randomUUID().slice(0, 8)}`;
  const snapshot = {
    theme: { theme: 'clean', rows: 'even' },
    pages: [
      {
        id: `${id}-home`,
        path: '',
        title: 'Home',
        frame: 'beside',
        hidden: false,
        layouts: {
          desktop: [
            { i: 'a1', x: 0, y: 0, w: 4, h: 6 },
            { i: 'b1', x: 4, y: 0, w: 6, h: 12 },
            { i: 'c1', x: 4, y: 12, w: 6, h: 2 },
          ],
        },
        blocks: [
          { id: 'a1', type: 'creator-header', props: { name: 'Lena Cole' } },
          {
            id: 'b1',
            type: 'youtube-video',
            props: {
              video: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
              title: 'Big Buck Bunny',
            },
          },
          { id: 'c1', type: 'text-block', props: { text: 'More to come.' } },
        ],
      },
    ],
  };
  d1(`INSERT INTO sites (id, workspace_id, status, live_version, selling_allowed)
        VALUES (${quoted(id)}, ${quoted(id)}, 'live', 1, 1);
      INSERT INTO handles (handle, site_id, kind)
        VALUES (${quoted(id)}, ${quoted(id)}, 'site');
      INSERT INTO versions (site_id, number, snapshot, published_by)
        VALUES (${quoted(id)}, 1, ${quoted(JSON.stringify(snapshot))}, 'video-tile');`);

  await page.goto(`${SITES}/${id}`);
  const tile = page.locator('[data-grid-block]').filter({
    has: page.locator('[data-block="youtube-video"]'),
  });
  await expect(tile.locator('.lv-tile-fill > div > details')).toHaveCount(1);
  const heights = await tile.evaluate((element) => {
    const height = (selector: string) =>
      element.querySelector(selector)!.getBoundingClientRect().height;
    const video = element.querySelector('details')!.getBoundingClientRect();
    return {
      box: height('.lv-tile-fill'),
      video: video.height,
      shape: (video.width * 9) / 16,
    };
  });
  // The tile is taller than the video's own shape, and the video fills it.
  expect(heights.box).toBeGreaterThan(heights.shape + 40);
  expect(Math.abs(heights.box - heights.video)).toBeLessThanOrEqual(1);
});
