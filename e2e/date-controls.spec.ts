import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { expectNoA11yViolations } from './a11y';
import { expectCleanLayout, settle } from './layout';
import { expect, test } from './fixtures';
import { newCreator, signInAs } from './live-page';

// The shared date controls (app#993) on the test build's /controls screen
// (CONTROLS_GALLERY=1). The gallery pins today to Monday 14 Dec 2026.

test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'the controls screen is only in the test build'
);

const open = async (page: Page) => {
  await signInAs(page, newCreator());
  await page.goto('/controls');
  await expect(page.locator('[data-dates-gallery]')).toBeVisible();
};

const part = (page: Page, title: string) =>
  page.getByRole('region', { name: title, exact: true });

test.describe('with scripts', () => {
  test.beforeEach(async ({ page }) => {
    await open(page);
    // The enhanced fields are drawn once the page has hydrated.
    await expect(page.locator('[data-date-field="native"]')).toHaveCount(0);
  });

  test('the calendar runs from the keyboard and says why a day is closed', async ({
    page,
  }) => {
    const calendar = part(page, 'Calendar').getByRole('group', {
      name: 'Bookings',
    });
    await expect(calendar.locator('[data-calendar-month]')).toHaveText(
      'December 2026'
    );
    const picked = calendar.locator('[data-day="2026-12-17"]');
    await expect(picked).toHaveAttribute('aria-pressed', 'true');
    await expect(picked).toHaveAttribute('tabindex', '0');
    await expect(picked).toHaveAccessibleName(/3 bookings/);
    await expect(calendar.locator('[data-day="2026-12-14"]')).toHaveAttribute(
      'aria-current',
      'date'
    );
    // Before today and at weekends can't be picked, and say so.
    await expect(calendar.locator('[data-day="2026-12-10"]')).toHaveAttribute(
      'aria-disabled',
      'true'
    );
    const saturday = calendar.locator('[data-day="2026-12-19"]');
    await expect(saturday).toHaveAccessibleName(/Closed at weekends/);
    await saturday.click({ force: true });
    await expect(part(page, 'Calendar').getByRole('status')).toHaveText(
      'Picked 2026-12-17'
    );

    await picked.focus();
    await page.keyboard.press('ArrowRight');
    await expect(calendar.locator('[data-day="2026-12-18"]')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(part(page, 'Calendar').getByRole('status')).toHaveText(
      'Picked 2026-12-18'
    );
    await page.keyboard.press('ArrowDown');
    await expect(calendar.locator('[data-day="2026-12-25"]')).toBeFocused();
    await page.keyboard.press('Home');
    await expect(calendar.locator('[data-day="2026-12-21"]')).toBeFocused();
    await page.keyboard.press('PageDown');
    await expect(calendar.locator('[data-calendar-month]')).toHaveText(
      'January 2027'
    );
    await expect(calendar.locator('[data-day="2027-01-21"]')).toBeFocused();

    // Back a month with the arrow button; it stops at the earliest month.
    await calendar.getByRole('button', { name: 'Show December 2026' }).click();
    await expect(
      calendar.getByRole('button', { name: 'Show November 2026' })
    ).toBeDisabled();
    await expectNoA11yViolations(page);
  });

  test('a calendar loading again keeps its size and shows a spinner', async ({
    page,
  }) => {
    const calendar = part(page, 'Calendar').getByRole('group', {
      name: 'Bookings',
    });
    const before = await calendar.boundingBox();
    await part(page, 'Calendar')
      .getByRole('button', { name: 'Load bookings again' })
      .click();
    await expect(calendar.locator('table')).toHaveAttribute(
      'aria-busy',
      'true'
    );
    await expect(calendar.locator('[data-calendar-mark]')).toHaveCount(0);
    expect((await calendar.boundingBox())?.height).toBe(before?.height);
    await expect(calendar.locator('[data-calendar-mark]')).toHaveCount(3, {
      timeout: 4000,
    });
  });

  test('day buttons are big enough to tap on a phone', async ({
    page,
  }, testInfo) => {
    const touch = testInfo.project.name === 'phone';
    const day = part(page, 'Calendar').locator('[data-day="2026-12-17"]');
    const box = await day.boundingBox();
    expect(box?.height).toBe(touch ? 44 : 36);
    const field = part(page, 'Date fields')
      .locator('[data-date-field]')
      .first();
    expect((await field.boundingBox())?.height).toBe(touch ? 44 : 32);
  });

  test('a range picks two days with the band between them', async ({
    page,
  }) => {
    const calendar = part(page, 'Range calendar').getByRole('group', {
      name: 'Report days',
    });
    await expect(calendar.locator('[data-calendar-month]')).toHaveCount(2);
    await expect(
      calendar.locator('td[data-range="middle"]').first()
    ).toBeVisible();
    await calendar.locator('[data-day="2026-11-03"]').click();
    await expect(part(page, 'Range calendar').getByRole('status')).toHaveText(
      '2026-11-03 to …'
    );
    await calendar.locator('[data-day="2026-11-10"]').click();
    await expect(part(page, 'Range calendar').getByRole('status')).toHaveText(
      '2026-11-03 to 2026-11-10'
    );
    await expect(calendar.locator('td[data-range="middle"]')).toHaveCount(6);
    // Days after today are out of reach here.
    await expect(calendar.locator('[data-day="2026-12-20"]')).toHaveAttribute(
      'aria-disabled',
      'true'
    );
  });

  test('a date field reads what is typed and opens a calendar', async ({
    page,
  }) => {
    const field = page.getByLabel('Publish on', { exact: true });
    await field.fill('21 dec 2026');
    await field.press('Enter');
    await expect(field).toHaveValue('21 Dec 2026');
    await field.fill('tomorrow');
    await field.press('Tab');
    await expect(field).toHaveValue('15 Dec 2026');

    await field.fill('next blue moon');
    await field.press('Tab');
    await expect(field).toHaveAttribute('aria-invalid', 'true');
    await expect(field).toHaveAccessibleDescription(
      /Type a date like 7 Dec 2026/
    );

    const pick = part(page, 'Date fields').locator('[data-date-pick]').first();
    await pick.click();
    const popover = page.getByRole('dialog', {
      name: 'Pick a date',
      exact: true,
    });
    await expect(popover).toBeVisible();
    // It opens on the day the field holds; the wrong words didn't change it.
    await expect(popover.locator('[data-day="2026-12-15"]')).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Enter');
    await expect(popover).toBeHidden();
    await expect(field).toHaveValue('16 Dec 2026');
    await expect(field).toBeFocused();
    await expect(field).not.toHaveAttribute('aria-invalid');

    // ArrowDown opens it too, and Escape closes it.
    await field.press('ArrowDown');
    await expect(popover).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(popover).toBeHidden();
    await expectNoA11yViolations(page);
  });

  test('a date field keeps to its limits and says them', async ({ page }) => {
    const field = page.getByLabel('Discount ends', { exact: true });
    await field.fill('1 Dec 2026');
    await field.press('Tab');
    await expect(field).toHaveAccessibleDescription(
      /Pick 14 Dec 2026 or later/
    );
    await field.fill('1 Jun 2027');
    await field.press('Tab');
    await expect(field).toHaveAccessibleDescription(/or earlier/);
    await field.fill('20 Dec 2026');
    await field.press('Tab');
    await expect(field).not.toHaveAttribute('aria-invalid');

    const dates = part(page, 'Date fields');
    await expect(
      dates.getByLabel('Turned off', { exact: true })
    ).toBeDisabled();
    const readOnly = dates.getByLabel('Read only', { exact: true });
    await expect(readOnly).toHaveAttribute('readonly', '');
  });

  test('a date range applies a ready-made range or two picked days', async ({
    page,
  }) => {
    const field = page.getByRole('button', { name: /^Answers sent/ });
    await field.click();
    const popover = page.getByRole('dialog', {
      name: 'Pick days',
      exact: true,
    });
    await expect(popover).toBeVisible();
    await popover.getByRole('button', { name: 'Last 7 days' }).click();
    await expect(popover).toBeHidden();
    await expect(field).toHaveAccessibleName('Answers sent 8 – 14 Dec 2026');

    await field.click();
    const apply = popover.getByRole('button', { name: 'Apply' });
    await popover.locator('[data-day="2026-12-02"]').first().click();
    await expect(popover.locator('[data-range-words]')).toHaveText(
      'Now pick the last day'
    );
    await expect(apply).toBeDisabled();
    await popover.locator('[data-day="2026-12-04"]').first().click();
    await expect(popover.locator('[data-range-words]')).toHaveText(
      '2 – 4 Dec 2026'
    );
    await apply.click();
    await expect(field).toHaveAccessibleName('Answers sent 2 – 4 Dec 2026');
    await expect(field).toBeFocused();

    // Cancel leaves it as it was.
    await field.click();
    await popover.locator('[data-day="2026-12-09"]').first().click();
    await popover.getByRole('button', { name: 'Cancel' }).click();
    await expect(field).toHaveAccessibleName('Answers sent 2 – 4 Dec 2026');
    await expectNoA11yViolations(page);
  });

  test('a time field reads what is typed and offers a list', async ({
    page,
  }) => {
    const ends = page.getByRole('combobox', { name: 'Ends at' });
    await expect(ends).toHaveValue('5:30 pm');
    await ends.fill('930 pm');
    await ends.press('Tab');
    await expect(ends).toHaveValue('9:30 pm');

    const starts = page.getByRole('combobox', { name: 'Starts at' });
    await starts.fill('9');
    await starts.press('Tab');
    await expect(starts).toHaveValue('09:00');
    await starts.focus();
    await starts.press('ArrowDown');
    await expect(starts).toHaveAttribute('aria-expanded', 'true');
    const list = page.getByRole('listbox', { name: 'Times' });
    await expect(list.getByRole('option', { name: '09:00' })).toHaveAttribute(
      'aria-selected',
      'true'
    );
    await starts.press('ArrowDown');
    await starts.press('Enter');
    await expect(starts).toHaveValue('09:30');
    await expect(starts).toHaveAttribute('aria-expanded', 'false');

    await starts.fill('25:99');
    await starts.press('Tab');
    await expect(starts).toHaveAttribute('aria-invalid', 'true');
    await expectNoA11yViolations(page);
  });

  test('day and time name the time zone', async ({ page }) => {
    const group = page.getByRole('group', { name: 'Publish at' });
    await expect(group.locator('[data-time-zone]')).toHaveText(
      'Times are in Europe/London (GMT)'
    );
    await group.getByLabel('Day', { exact: true }).fill('24 Dec 2026');
    await group.getByLabel('Day', { exact: true }).press('Tab');
    await group.getByRole('combobox', { name: 'Time' }).fill('18:00');
    await group.getByRole('combobox', { name: 'Time' }).press('Tab');
    await expect(group.getByLabel('Day', { exact: true })).toHaveValue(
      '24 Dec 2026'
    );
  });

  test('a form posts the same values a native field would', async ({
    page,
  }) => {
    const form = page.locator('[data-dates-form]');
    await form.getByRole('button', { name: 'Send the form' }).click();
    await expect(form.locator('[data-posted]')).toHaveText(
      'day=2026-12-17 & time=09:30 & from=2026-12-01 & to=2026-12-14 & at=2026-12-24T18:00'
    );
    await form.getByLabel('Day to post', { exact: true }).fill('2 Jan 2027');
    await form.getByLabel('Day to post', { exact: true }).press('Tab');
    await form.getByRole('button', { name: 'Send the form' }).click();
    await expect(form.locator('[data-posted]')).toContainText(
      'day=2027-01-02 &'
    );
  });

  test('the date controls pass the layout check, with longer words too', async ({
    page,
  }, testInfo) => {
    await settle(page);
    await expectCleanLayout(page, testInfo, 'dates', {
      within: '[data-dates-gallery]',
      stress: [
        '[data-dates-gallery] label',
        '[data-dates-gallery] [id$="-hint"]',
      ],
    });
    // An open calendar fits the screen. Load the page again first: the
    // longer words above are the check's own change to the page, and a
    // phone zooms out to fit them, so the screen would read wider.
    await page.reload();
    await settle(page);
    await page.getByRole('button', { name: /^Answers sent/ }).click();
    const popover = page.getByRole('dialog', {
      name: 'Pick days',
      exact: true,
    });
    await expect(popover).toBeVisible();
    // It is placed in the frame after it opens, so look until it has, and
    // say what was seen if it never fits.
    await expect
      .poll(() =>
        popover.evaluate((el) => {
          const box = el.getBoundingClientRect();
          return {
            fits: box.left >= 0 && box.right <= window.innerWidth,
            left: Math.round(box.left),
            right: Math.round(box.right),
            screen: window.innerWidth,
            page: document.documentElement.scrollWidth,
          };
        })
      )
      .toMatchObject({ fits: true });
    // Nothing in the date controls needs more than the phone's own width.
    // (A phone zooms out to fit a page that is too wide, so the screen can
    // read wider than the device when another part of this gallery is wide;
    // measure each part's narrowest size against the device instead.)
    const device = page.viewportSize()?.width ?? 0;
    const room = device - 32; // the page's 16 px each side
    const narrowest = await page.evaluate(() => {
      const need = (el: HTMLElement) => {
        const before = el.style.width;
        el.style.width = 'min-content';
        const width = el.getBoundingClientRect().width;
        el.style.width = before;
        return Math.ceil(width);
      };
      const named = (el: HTMLElement) =>
        el.querySelector('h2')?.textContent?.trim() ?? el.tagName.toLowerCase();
      const parts = [
        ...document.querySelectorAll<HTMLElement>(
          '[data-dates-gallery] > section'
        ),
      ].map((el) => ({ part: named(el), width: need(el) }));
      const others = [...document.querySelectorAll<HTMLElement>('main > *')]
        .filter((el) => !el.matches('[data-dates-gallery]'))
        .map((el) => ({ part: named(el), width: need(el) }));
      return { parts, others };
    });
    const wideOthers = narrowest.others.filter((o) => o.width > room);
    if (wideOthers.length) {
      testInfo.annotations.push({
        type: 'wider than the phone, outside the date controls',
        description: wideOthers.map((o) => `${o.part} ${o.width}px`).join('; '),
      });
      console.log(
        'Wider than the phone, outside the date controls:',
        wideOthers
      );
    }
    expect(narrowest.parts.length).toBe(7);
    expect(narrowest.parts.filter((p) => p.width > room)).toEqual([]);
    // The open calendar's narrowest size fits the phone, less its 8 px
    // each side.
    const popoverNeeds = await popover.evaluate((el) => {
      const before = el.style.width;
      el.style.width = 'min-content';
      const width = el.getBoundingClientRect().width;
      el.style.width = before;
      return Math.ceil(width);
    });
    expect(popoverNeeds).toBeLessThanOrEqual(device - 16);
  });
});

// Pictures for the UI review (levuche-ui-review): 320, 390, 1024 and 1440 px,
// light and dark, with a calendar open. Only in CI, where the help-pictures
// step keeps test-results/help-pictures/ for a session without a browser.
test.describe('pictures', () => {
  test.skip(!process.env.CI, 'pictures are taken in CI, where they are kept');
  const OUT = join('test-results', 'help-pictures', 'date-controls');

  test('the date controls at every size', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'once is enough');
    test.setTimeout(180_000);
    mkdirSync(OUT, { recursive: true });
    await open(page);
    for (const width of [320, 390, 1024, 1440])
      for (const scheme of ['light', 'dark'] as const) {
        await page.setViewportSize({ width, height: 900 });
        await page.emulateMedia({ colorScheme: scheme });
        await settle(page);
        const gallery = page.locator('[data-dates-gallery]');
        await gallery.screenshot({
          path: join(OUT, `dates-${width}-${scheme}.png`),
        });
        const field = part(page, 'Date fields').getByRole('textbox', {
          name: /^Look again on/,
        });
        await field.scrollIntoViewIfNeeded();
        await field.press('ArrowDown');
        await expect(
          page.locator('[data-date-popover]:popover-open')
        ).toBeVisible();
        await page.screenshot({
          path: join(OUT, `date-open-${width}-${scheme}.png`),
        });
        await page.keyboard.press('Escape');
        await page.getByRole('button', { name: /^Visits/ }).click();
        await expect(
          page.getByRole('dialog', { name: 'Pick days', exact: true })
        ).toBeVisible();
        await page.screenshot({
          path: join(OUT, `range-open-${width}-${scheme}.png`),
        });
        await page.keyboard.press('Escape');
      }
  });
});

test.describe('without scripts', () => {
  test.use({ javaScriptEnabled: false });

  test('the fields are the browser’s own and still post', async ({ page }) => {
    await open(page);
    const form = page.locator('[data-dates-form]');
    await expect(form.locator('input[type="date"][name="day"]')).toHaveCount(1);
    await expect(form.locator('input[type="time"][name="time"]')).toHaveCount(
      1
    );
    await expect(form.locator('input[type="date"][name="from"]')).toHaveCount(
      1
    );
    await expect(
      form.locator('input[type="datetime-local"][name="at"]')
    ).toHaveCount(1);
    await expect(
      page.getByLabel('Publish on', { exact: true })
    ).toHaveAttribute('type', 'date');
  });
});
