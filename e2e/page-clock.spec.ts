import { randomUUID } from 'node:crypto';
import { expect, type Page, test } from '@playwright/test';
import { d1 } from './database';
import { SITES } from './live-page';

// Countdown and Local time on a published page, which runs no script: the
// Worker says when it drew the page and how old this copy is
// (sites/src/page-clock.ts), and the style sheet moves the numbers.

test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'Needs a local database and the sites Worker.'
);

test.use({ javaScriptEnabled: false });

const quoted = (text: string) => `'${text.replaceAll("'", "''")}'`;

/** The numbers a clock shows now, as the browser worked them out. */
const numbers = (page: Page, block: string) =>
  page
    .locator(`[data-block="${block}"] [data-clock-number]`)
    .evaluateAll((all) =>
      all.map((one) => Number(getComputedStyle(one).getPropertyValue('--tick')))
    );

test('both clocks run on a live page, and are right again when it is opened later', async ({
  page,
}) => {
  const id = `page-clock-${randomUUID().slice(0, 8)}`;
  // Two days, three hours and some minutes on.
  const to = Date.now() + ((2 * 24 + 3) * 3600 + 34 * 60) * 1000;
  const snapshot = {
    theme: { theme: 'clean' },
    pages: [
      {
        id: `${id}-home`,
        path: '',
        title: 'Home',
        frame: 'column',
        hidden: false,
        layouts: {},
        blocks: [
          { id: 'a1', type: 'creator-header', props: { name: 'Lena Cole' } },
          {
            id: 'b1',
            type: 'countdown',
            props: {
              title: 'Doors open in',
              to: new Date(to).toISOString(),
              showSeconds: true,
            },
          },
          { id: 'c1', type: 'local-time', props: { city: 'mumbai' } },
        ],
      },
    ],
  };
  d1(`INSERT INTO sites (id, workspace_id, status, live_version, selling_allowed)
        VALUES (${quoted(id)}, ${quoted(id)}, 'live', 1, 1);
      INSERT INTO handles (handle, site_id, kind)
        VALUES (${quoted(id)}, ${quoted(id)}, 'site');
      INSERT INTO versions (site_id, number, snapshot, published_by)
        VALUES (${quoted(id)}, 1, ${quoted(JSON.stringify(snapshot))}, 'page-clock');`);

  /** The seconds left on the countdown, and how far that is from the truth. */
  const left = async () => {
    const [days, hours, minutes, seconds] = await numbers(page, 'countdown');
    const shown = ((days * 24 + hours) * 60 + minutes) * 60 + seconds;
    return { shown, off: Math.abs(shown - (to - Date.now()) / 1000) };
  };
  const right = async () => {
    expect((await left()).off).toBeLessThan(5);
    // Mumbai is five and a half hours ahead all year.
    const [hour, minute] = await numbers(page, 'local-time');
    const there = Math.floor((Date.now() / 60_000 + 330) % 720);
    const off = Math.abs((hour % 12) * 60 + minute - there);
    expect(Math.min(off, 720 - off)).toBeLessThanOrEqual(1);
  };

  await page.goto(`${SITES}/${id}`);
  await right();
  const first = (await left()).shown;
  await expect.poll(async () => (await left()).shown).toBeLessThan(first - 1);

  // The copy kept from the first visit says how old it is.
  await page.waitForTimeout(4000);
  await page.reload();
  await right();

  // Right for a visitor who asks for less motion too: the numbers change in
  // place, and only one half of the day shows.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  await right();
  const halves = page.locator('[data-block="local-time"]').getByText(/^[AP]M$/);
  await expect(halves).toHaveCount(2);
  await expect(halves.filter({ visible: true })).toHaveCount(1);
});
