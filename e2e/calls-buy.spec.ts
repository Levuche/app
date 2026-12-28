import { randomUUID } from 'node:crypto';
import {
  type APIRequestContext,
  expect,
  type Locator,
  type Page,
  test,
} from '@playwright/test';
import { expectNoA11yViolations } from './a11y';
import { d1 } from './database';
import { APP, livePage, MOCK, newCreator, signInAs, SITES } from './live-page';
import { STAND_IN_ORG } from './stand-in-selling.mjs';

// Booking a call from a creator page (#370), in Chromium, Firefox and WebKit
// (the buy-* projects): the free times as links, another zone, the press
// that pays for the time picked, a time someone else takes meanwhile, no
// times at all, and a free call. The page runs no script, so each choice is
// a page of its own. Skipped on a deployed preview. All made up.
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'Needs the stand-in Buildbase server, a local database and the sites Worker.'
);

/** Every day 9 to 5 in London, half-hour calls, booked an hour ahead. */
const HOURS = {
  timeZone: 'Europe/London',
  slotMinutes: 30,
  minNoticeMinutes: 60,
  maxDaysAhead: 60,
  weekly: Object.fromEntries(
    ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((day) => [
      day,
      [{ from: '09:00', to: '17:00' }],
    ])
  ),
  buyerCancel: { minutesBefore: 1440, refund: 'full' },
  buyerReschedule: { minutesBefore: 120, maxTimes: 2 },
};

/** Puts a call on sale on the live page, as buy.spec.ts's onSale does. */
async function callOnSale(
  request: APIRequestContext,
  id: string,
  amount: number
) {
  const site = `(SELECT id FROM sites WHERE workspace_id = '${id}')`;
  await request.post(`${MOCK}/e2e/seller`, {
    data: { workspaceId: id, state: 'ready' },
  });
  const made = await request.post(`${MOCK}/e2e/item`, {
    data: {
      workspaceId: id,
      title: 'Test call',
      typeKey: 'call',
      content: 'link',
      amount,
      booking: HOURS,
    },
  });
  expect(made.ok()).toBe(true);
  const { item } = (await made.json()) as {
    item: { _id: string; variants: { id: string; prices: { id: string }[] }[] };
  };
  const [variant] = item.variants;
  const blockId = `call-${randomUUID().slice(0, 8)}`;
  const confirmation = randomUUID();
  const block = JSON.stringify({
    id: blockId,
    type: 'booking-card',
    props: {
      title: 'Book a test call',
      sell: {
        itemId: item._id,
        variantId: variant.id,
        priceId: variant.prices[0].id,
      },
    },
  });
  const legal = JSON.stringify({
    contact: { email: 'seller@example.com' },
    terms: 'https://seller.example/terms',
    refund: 'https://seller.example/refund',
  });
  d1(`INSERT INTO versions (site_id, number, snapshot, published_by)
         SELECT site_id, 2,
           json_set(
             json_insert(snapshot, '$.pages[0].blocks[#]', json('${block}')),
             '$.legal',
             json_patch(coalesce(json_extract(snapshot, '$.legal'), '{}'),
               json('${legal}'))
           ),
           'e2e'
         FROM versions WHERE site_id = ${site} AND number = 1;
       INSERT INTO sale_confirmations (id, site_id, block_id, item_id,
         variant_id, price_id, amount, currency, type_key, fee_rule_hash,
         terms_version, user_id, minutes)
         VALUES ('${confirmation}', ${site}, '${blockId}', '${item._id}',
         '${variant.id}', '${variant.prices[0].id}', ${amount}, 'usd', 'call',
         '${'a'.repeat(64)}', 'e2e-1', 'e2e', 30);
       INSERT INTO version_sales (site_id, version, confirmation_id)
         VALUES (${site}, 2, '${confirmation}');
       UPDATE sites SET live_version = 2, selling_allowed = 1
         WHERE id = ${site};
       UPDATE ops_flags SET value = 1 WHERE name = 'selling';`);
  return { itemId: item._id, blockId };
}

/** A live page with a call on sale, seen by a visitor with no account. */
async function callPage(
  page: Page,
  request: APIRequestContext,
  name: string,
  amount: number
) {
  await signInAs(page, newCreator());
  const { id, handle } = await livePage(page, request, name);
  const { itemId, blockId } = await callOnSale(request, id, amount);
  await page.context().clearCookies();
  const pageUrl = `${SITES}/${handle}`;
  return { id, itemId, pageUrl, buyUrl: `${pageUrl}/buy/${blockId}` };
}

const fill = async (page: Page) => {
  await page.getByLabel('Your name').fill('Test Buyer');
  await page.getByLabel('Your email').fill('buyer@example.com');
};

test('a visitor picks a time in their zone and pays for it', async ({
  page,
  request,
}) => {
  test.setTimeout(90_000);
  const { itemId, pageUrl, buyUrl } = await callPage(
    page,
    request,
    'Calls on sale',
    2000
  );
  await page.goto(pageUrl);
  await page
    .locator(`a[href$="${new URL(buyUrl).pathname}"]`)
    .first()
    .click();
  const main = page.locator('main');
  await expect(main.locator('[data-buy-state="times"]')).toBeVisible();
  await expect(main).toContainText('Test call');
  await expect(main).toContainText('$20');
  await expect(main).toContainText('You can cancel until 24 hours before');
  await expectNoA11yViolations(page);

  // Another zone, with a plain form: the creator's time shows beside each.
  await page.getByLabel('Time zone').selectOption('Asia/Kolkata');
  await page.getByRole('button', { name: 'Show times' }).click();
  await expect(main).toContainText('Times are in Kolkata time.');
  await expect(main.locator('[data-slot]').first()).toContainText('in London');
  await page.setViewportSize({ width: 390, height: 844 });
  await expectNoA11yViolations(page);

  // The second day, then its first time: the form shows it.
  await main
    .getByRole('navigation', { name: 'Days' })
    .getByRole('link')
    .nth(1)
    .click();
  const time = main.locator('[data-slot]').first();
  const slot = (await time.getAttribute('data-slot'))!;
  await time.click();
  await expect(main.locator('[data-booking] time')).toHaveAttribute(
    'datetime',
    slot
  );
  await expect(main.locator('[data-creator-time]')).toContainText('in London');
  await expectNoA11yViolations(page);
  await fill(page);
  await page.getByRole('button', { name: 'Continue to payment' }).click();
  await expect(
    page.getByRole('heading', { name: 'Pay 20.00 USD' })
  ).toBeVisible();

  // Cancelled, the times are back in the same zone.
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(main).toContainText('Times are in Kolkata time.');

  // Picked again, but someone else takes it before the press.
  await page.goto(
    `${buyUrl}?tz=Asia%2FKolkata&slot=${encodeURIComponent(slot)}`
  );
  await fill(page);
  await request.post(`${MOCK}/e2e/take-slot`, {
    data: { id: itemId, slotStart: slot },
  });
  await page.getByRole('button', { name: 'Continue to payment' }).click();
  await expect(main.locator('[data-time-taken]')).toHaveText(
    'That time isn’t free any more. Pick another.'
  );
  await expect(main.locator(`[data-slot="${slot}"]`)).toHaveCount(0);
  await expectNoA11yViolations(page);

  // The next one is free: paid, it goes on to the order page.
  await main.locator('[data-slot]').first().click();
  await fill(page);
  await page.getByRole('button', { name: 'Continue to payment' }).click();
  await page.getByRole('button', { name: 'Pay' }).click();
  await expect(page).toHaveURL(
    /\/order\?tz=Asia%2FKolkata&order=[a-f0-9]{24}&/
  );
});

test('a free call books with no payment; with no hours left the page says so', async ({
  page,
  request,
}) => {
  test.setTimeout(90_000);
  const { itemId, buyUrl } = await callPage(page, request, 'Free calls', 0);
  await page.goto(buyUrl);
  const main = page.locator('main');
  await expect(main).toContainText('Free');
  await main.locator('[data-slot]').first().click();
  await fill(page);
  await page.getByRole('button', { name: 'Get it free' }).click();
  await expect(page).toHaveURL(
    /\/order\?tz=[^&]+&order=[a-f0-9]{24}&token=\w+$/
  );

  await request.post(`${MOCK}/e2e/item`, {
    data: {
      id: itemId,
      booking: { ...HOURS, maxDaysAhead: 1, minNoticeMinutes: 43200 },
    },
  });
  await expect(async () => {
    await page.goto(buyUrl);
    await expect(main).toContainText(
      'No free times right now. Check back soon.',
      { timeout: 1000 }
    );
  }).toPass({ timeout: 40_000 });
  await expectNoA11yViolations(page);
});

test('a buyer moves a booking, cancels in time for the money back, and not after', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  const { buyUrl } = await callPage(page, request, 'Changing calls', 2000);
  const main = page.locator('main');
  /** Books a time two weeks or more away and lands on its order page. */
  const book = async () => {
    await page.goto(`${buyUrl}?tz=Europe%2FLondon`);
    await page.getByRole('link', { name: 'Later dates' }).click();
    await main.locator('[data-slot]').first().click();
    await fill(page);
    await page.getByRole('button', { name: 'Continue to payment' }).click();
    await page.getByRole('button', { name: 'Pay' }).click();
    await expect(main).toContainText('You’re booked');
    return new URL(page.url());
  };
  const first = await book();
  const was = await main
    .locator('[data-buy-when] time')
    .getAttribute('datetime');
  await expect(main).toContainText('You can still cancel for a full refund.');
  await expect(main.getByRole('link', { name: 'Join online' })).toBeVisible();
  await expectNoA11yViolations(page);

  // Moved: pick a time, confirm it, and the order shows the new one.
  await main.getByRole('link', { name: 'Move booking' }).click();
  await expect(main.locator('[data-move-step="pick"]')).toBeVisible();
  // One "pick a time" heading, not two.
  await expect(
    main.getByRole('heading', { name: 'Pick a', exact: false })
  ).toHaveText(['Pick a new time']);
  await expectNoA11yViolations(page);
  const to = main.locator('[data-slot]').last();
  const slot = (await to.getAttribute('data-slot'))!;
  await to.click();
  await expect(main.locator('[data-move-to] time')).toHaveAttribute(
    'datetime',
    slot
  );
  // The press on the time leaves the pointer where Move booking now is, and
  // ui's buttons fade under it: checked at rest, as people first see it.
  await page.mouse.move(0, 0);
  await expectNoA11yViolations(page);
  await page.getByRole('button', { name: 'Move booking' }).click();
  await expect(main).toContainText('Moved to a new time.');
  const when = main.locator('[data-buy-when] time');
  await expect(when).toHaveAttribute('datetime', slot);
  expect(slot).not.toBe(was);

  // Five hours before, a day's notice is over: said in words, not done.
  await main.getByRole('link', { name: 'Cancel booking' }).click();
  await expect(main).toContainText('You get $20 back to how you paid.');
  await page.setViewportSize({ width: 390, height: 844 });
  await expectNoA11yViolations(page);
  const soon = (minutes: number) =>
    request.post(`${MOCK}/e2e/booking-soon`, {
      data: { orderId: first.searchParams.get('order'), minutes },
    });
  await soon(300);
  await page.getByRole('button', { name: 'Cancel booking' }).click();
  await expect(main.locator('[data-order-call-note]')).toContainText(
    'This booking can’t be cancelled here any more.'
  );
  await expect(main.getByRole('link', { name: 'Cancel booking' })).toHaveCount(
    0
  );

  // In time again: cancelled, with the money back.
  await soon(3000);
  await page.goto(first.href);
  await main.getByRole('link', { name: 'Cancel booking' }).click();
  await page.getByRole('button', { name: 'Cancel booking' }).click();
  await expect(main).toContainText('This booking is cancelled');
  await expect(main).toContainText('$20 went back to how you paid.');
  await expect(main.getByRole('link', { name: 'Join online' })).toHaveCount(0);
  await expectNoA11yViolations(page);
});

test('the creator sees a booking and gives their calendar a private address', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  const creator = newCreator();
  await signInAs(page, creator);
  const { id } = await livePage(page, request, 'Bookings to run');
  const { itemId } = await callOnSale(request, id, 0);
  // A free call, booked as the sites Worker books one: made up throughout.
  const from = new Date(Date.now() + 3 * 86_400_000).toISOString();
  const times = await request.get(
    `${MOCK}/api/v1/public/items/${itemId}/slots?from=${from}`,
    { headers: { 'x-session-id': 'e2e-buyer' } }
  );
  const [slot] = ((await times.json()) as { slots: { start: string }[] }).slots;
  const booked = await request.post(
    `${MOCK}/api/v1/server/commerce/guest/items/${itemId}/checkout`,
    {
      headers: { authorization: `Bearer ${STAND_IN_ORG}:e2e-not-a-key` },
      data: {
        slotStart: slot.start,
        successUrl: `${SITES}/order`,
        cancelUrl: SITES,
        name: 'Ana Example',
        email: 'ana@example.com',
        buyerIp: '203.0.113.9',
      },
    }
  );
  expect(booked.ok()).toBe(true);

  await page.goto(`${APP}/sites/${id}/selling/bookings`);
  const list = page.locator('[data-seller-bookings]');
  await expect(list).toContainText('Test call');
  await expect(page.locator('[data-bookings-overbooked]')).toHaveCount(0);
  const feed = page.locator('[data-booking-feed]');
  await expect(feed).toHaveAttribute('data-booking-feed', 'off');
  await feed.getByRole('button', { name: 'Make an address' }).click();
  const shown = feed.locator('[data-booking-feed-address]');
  await expect(shown).toContainText('/api/calendar/');
  await expectNoA11yViolations(page, '[data-selling-area]');
  await page.setViewportSize({ width: 390, height: 844 });
  await expectNoA11yViolations(page, '[data-selling-area]');

  // Read with no session, as a calendar app does.
  const pathOf = async () => new URL((await shown.innerText()).trim()).pathname;
  const first = await pathOf();
  const read = await fetch(`${APP}${first}`);
  expect(read.status).toBe(200);
  expect(read.headers.get('content-type')).toContain('text/calendar');
  const file = await read.text();
  expect(file).toContain('SUMMARY:Test call with Ana');
  expect(file).not.toContain('Example');

  // A new address ends the first; turned off, none works.
  await feed.getByRole('button', { name: 'Make a new address' }).click();
  await expect(shown).not.toContainText(first);
  expect((await fetch(`${APP}${first}`)).status).toBe(410);
  const second = await pathOf();
  await feed.getByRole('button', { name: 'Turn it off' }).click();
  await expect(feed).toHaveAttribute('data-booking-feed', 'off');
  expect((await fetch(`${APP}${second}`)).status).toBe(410);
});

// The creator's calendar and meeting links (#265): what can't be connected
// isn't offered; one link for every call is checked before it's saved; a
// connected calendar can be turned down, breaks out loud and comes off.
test('a creator sets one link for every call and connects a calendar', async ({
  page,
  request,
}) => {
  test.setTimeout(90_000);
  await signInAs(page, newCreator());
  const { id } = await livePage(page, request, 'Links for calls');
  await request.post(`${MOCK}/e2e/seller`, {
    data: { workspaceId: id, state: 'ready' },
  });
  const sync = (data: Record<string, unknown>) =>
    request.post(`${MOCK}/e2e/calendar-sync`, {
      data: { workspaceId: id, ...data },
    });
  const address = `${APP}/sites/${id}/selling/bookings`;
  await page.goto(address);
  const meeting = page.locator('[data-call-meeting]');
  await expect(meeting).toHaveAttribute('data-call-meeting', 'none');
  // Nothing is set up to connect, so nothing offers it.
  await expect(page.locator('[data-call-calendar]')).toHaveCount(0);
  await expect(meeting.getByRole('radio')).toHaveCount(2);

  // The radios and switches are drawn: a press lands on their label.
  const press = (card: Locator, words: string) =>
    card.locator('label', { hasText: words }).click();
  await press(meeting, 'The same link for every call');
  const link = meeting.getByLabel('Meeting link', { exact: true });
  const save = meeting.getByRole('button', { name: 'Save', exact: true });
  await save.click();
  await expect(link).toHaveAttribute('aria-invalid', 'true');
  await expect(meeting).toContainText('Add the link buyers join with.');
  await link.fill('meet.example.com/room');
  await save.click();
  await expect(meeting).toContainText('It starts with https://.');
  await link.fill('https://meet.example.com/room');
  await save.click();
  await expect(meeting).toHaveAttribute('data-call-meeting', 'link');
  await expect(
    meeting.getByRole('status').filter({ hasText: 'Saved.' })
  ).toBeVisible();
  await page.reload();
  await expect(link).toHaveValue('https://meet.example.com/room');

  await sync({ available: { google: true, zoom: true } });
  await page.reload();
  const calendar = page.locator('[data-call-calendar]');
  // A new Meet link needs the calendar first, and says so.
  const meet = meeting.getByRole('radio', { name: /Google Meet/ });
  await expect(meet).toBeDisabled();
  await expect(meeting).toContainText('Connect Google Calendar first.');
  // A slow answer: each press shows at once, before anything is saved. Once
  // let go, the route stays and lets every later request straight through.
  const slowly = async (path: string) => {
    let answer = () => {};
    const waits = new Promise<void>((done) => (answer = done));
    await page.route(path, async (route) => {
      if (route.request().method() !== 'OPTIONS') await waits;
      await route.continue();
    });
    return () => answer();
  };
  const connects = await slowly('**/calendar-sync/google/connect');
  const connect = calendar.locator('[data-connect="google"]');
  await connect.click();
  await expect(connect).toHaveAttribute('aria-busy', 'true');
  connects();
  await expect(page.locator('[data-banner="ok"]')).toContainText('Connected.');
  await expect(page).toHaveURL(address);
  await expect(calendar).toContainText('creator@example.com');
  await expect(meet).toBeEnabled();
  await expectNoA11yViolations(page, '[data-selling-area]');
  await page.setViewportSize({ width: 390, height: 844 });
  await expectNoA11yViolations(page, '[data-selling-area]');
  await page.setViewportSize({ width: 1280, height: 720 });

  const busy = calendar.getByRole('switch', { name: /Hide times/ });
  await expect(busy).toBeChecked();
  const saves = await slowly('**/calendar-sync/google');
  await press(calendar, 'Hide times');
  await expect(busy).not.toBeChecked();
  await expect(busy).toBeDisabled();
  saves();
  await expect(busy).toBeEnabled();
  await expect(busy).not.toBeChecked();
  await page.reload();
  await expect(busy).not.toBeChecked();
  // Said once: the reload doesn't say Connected again.
  await expect(page.locator('[data-banner="ok"]')).toHaveCount(0);

  await press(meeting, 'Google Meet');
  await meeting.getByLabel(/Backup link/).fill('');
  await save.click();
  await expect(meeting).toHaveAttribute('data-call-meeting', 'google_meet');
  await expect(page.locator('[data-call-no-links]')).toHaveCount(0);

  // The calendar stops letting Levuche in: both cards say what it means.
  await sync({ status: 'error' });
  await page.reload();
  await expect(page.locator('[data-connection-broken]')).toContainText(
    'Google Calendar stopped working.'
  );
  await expect(page.locator('[data-call-no-links]')).toBeVisible();
  await calendar.getByRole('button', { name: 'Connect again' }).click();
  await expect(page.locator('[data-banner="ok"]')).toBeVisible();
  await expect(page.locator('[data-connection-broken]')).toHaveCount(0);

  await calendar
    .getByRole('button', { name: 'Disconnect Google Calendar' })
    .click();
  await page.locator('[data-confirm="disconnect-google"]').click();
  await expect(
    calendar.getByRole('button', { name: 'Connect Google Calendar' })
  ).toBeVisible();
});
