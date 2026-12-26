import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { expectNoA11yViolations } from './a11y';
import { d1 } from './database';
import { APP, livePage, MOCK, newCreator, signInAs, SITES } from './live-page';

// Emails to buyers (#279): a creator writes to those who said yes on the
// buy page, the sites Worker's job sends it through the stand-in Buildbase
// (nothing leaves the machine), and a buyer's stop link ends them. The box
// itself is in buy.spec.ts. Skipped on a deployed preview.
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'Needs the stand-in Buildbase server, a local database and the sites Worker.'
);

const ORG_KEY = '000000000000000000000e2e:e2e-not-a-key';

type Sent = {
  to: { email: string };
  subject: string;
  text: string;
  fromName?: string;
  replyTo?: string;
};

test('a creator emails buyers who said yes, and one stops them', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  const creator = newCreator();
  await signInAs(page, creator);
  const { id } = await livePage(page, request, 'Writes to buyers');
  const site = `(SELECT id FROM sites WHERE workspace_id = '${id}')`;
  const post = async (path: string, data: object, headers = {}) => {
    const answer = await request.post(`${MOCK}${path}`, { data, headers });
    expect(answer.ok(), path).toBe(true);
    return answer.json();
  };
  const emails = `${APP}/sites/${id}/selling/emails`;
  const run = randomUUID().slice(0, 8);
  const yes = `yes-${run}@example.com`;
  const never = `never-${run}@example.com`;

  // The page sells; nobody has bought, so there's nobody to write to.
  await post('/e2e/seller', { workspaceId: id, state: 'ready' });
  const { item } = await post('/e2e/item', {
    workspaceId: id,
    title: 'Test wallpapers',
    amount: 1200,
  });
  d1(`UPDATE ops_flags SET value = 1 WHERE name = 'selling'`);
  await page.goto(emails);
  await expect(page.locator('[data-emails-nobody]')).toContainText(
    'Nobody to write to yet'
  );

  // Two buy; one of them ticked the box.
  const buy = async (email: string) => {
    const { order } = await post(
      `/api/v1/server/commerce/guest/items/${item._id}/checkout`,
      {
        variantId: item.variants[0].id,
        priceId: item.variants[0].prices[0].id,
        name: 'Test Buyer',
        buyerIp: '203.0.113.7',
        email,
        successUrl: `${SITES}/order`,
        cancelUrl: SITES,
      },
      { authorization: `Bearer ${ORG_KEY}` }
    );
    await page.goto(`${MOCK}/item-checkout?order=${order._id}`);
    await page.getByRole('button', { name: /^Pay/ }).click();
    return order._id as string;
  };
  const yesOrder = await buy(yes);
  await buy(never);
  d1(
    `INSERT INTO buyer_consents (id, order_id, site_id, block_id, item_id,
       kind, wording_version) SELECT '${randomUUID()}', '${yesOrder}', id,
       'b1', '${item._id}', 'seller-news', '1'
       FROM sites WHERE workspace_id = '${id}'`
  );

  // An email needs the seller's address first.
  await page.goto(emails);
  await expect(page.locator('[data-banner="warn"]')).toContainText(
    'Add your address first'
  );
  d1(
    `UPDATE sites SET legal = json_set(legal, '$.contact',
       json('{"email":"seller@example.com","address":"1 Test Street"}'))
       WHERE id = ${site}`
  );
  await page.goto(emails);
  await expect(page.getByLabel('Who gets it')).toContainText(
    'Everyone who said yes (1)'
  );
  await expectNoA11yViolations(page, '[data-selling-area]');

  // Nothing typed is said on the form, and nothing is asked.
  await page.getByRole('button', { name: 'Send email' }).click();
  await expect(page.locator('[data-email-answer]')).toHaveText(
    'Nothing was sent. Fix what’s marked.'
  );
  const subject = `News ${run}`;
  await page.getByLabel('Subject').fill(subject);
  await page.getByLabel('Message').fill('Something new for you.');

  const sent = async () =>
    ((await (await request.get(`${MOCK}/e2e/emails`)).json()) as Sent[]).filter(
      (one) => one.subject === subject
    );
  await page.getByRole('button', { name: 'Send me a test' }).click();
  await expect(page.locator('[data-email-answer]')).toContainText(
    'Test sent to '
  );
  expect(await sent()).toHaveLength(1);

  await page.getByRole('button', { name: 'Send email' }).click();
  const confirm = page.locator('#send-buyer-email');
  await expect(confirm).toContainText('It goes to 1 person.');
  await confirm.getByRole('button', { name: 'Send email' }).click();
  const row = page.locator('[data-buyer-email]');
  await expect(row).toHaveAttribute('data-status', 'queued');
  await expect(row).toContainText(subject);

  // The job, once the few minutes to cancel are over.
  const job = async () => {
    const answer = await request.get(
      `${SITES}/cdn-cgi/handler/scheduled?cron=${encodeURIComponent('*/5 * * * *')}`
    );
    expect(answer.ok()).toBe(true);
  };
  await job();
  expect(await sent()).toHaveLength(1);
  d1(
    `UPDATE buyer_emails SET send_after = '2026-01-01T00:00:00.000Z'
       WHERE site_id = ${site}`
  );
  await expect(async () => {
    await job();
    expect(await sent()).toHaveLength(2);
  }).toPass();
  const copy = (await sent()).find((one) => one.to.email === yes);
  expect(copy?.text).toContain('Something new for you.');
  // Under the seller's name, and a reply reaches the seller.
  expect(copy?.fromName).toMatch(/\S via Levuche$/);
  expect(copy?.replyTo).toBe('seller@example.com');
  expect((await sent()).some((one) => one.to.email === never)).toBe(false);
  await expect(async () => {
    await page.goto(emails);
    await expect(row).toHaveAttribute('data-status', 'sent', { timeout: 1000 });
  }).toPass();
  await expect(row).toContainText('Sent to 1 of 1 people');

  // The buyer stops them, with no account. Opening the link isn't enough.
  const link = /https?:\S+\/stop-emails\/[a-f0-9]{32}/.exec(copy?.text ?? '');
  await page.context().clearCookies();
  await page.goto(link?.[0] ?? '');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Stop emails from Test seller?'
  );
  await expectNoA11yViolations(page, 'main');
  // Nor is a post that isn't the mailbox's own button (RFC 8058).
  const oneClick = `${link?.[0]}/now`;
  expect((await request.post(oneClick, { form: { a: 'b' } })).status()).toBe(
    400
  );
  await page.goto(oneClick);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Stop emails from Test seller?'
  );
  await page.getByRole('button', { name: 'Stop these emails' }).click();
  await expect(page.locator('[data-emails-stopped]')).toHaveText(
    'You won’t get news from Test seller any more.'
  );
  // The mailbox's button works too, with no account, and twice is fine.
  const pressed = await request.post(oneClick, {
    form: { 'List-Unsubscribe': 'One-Click' },
  });
  expect(pressed.status()).toBe(200);

  // Back on the screen, there's nobody left to write to.
  await signInAs(page, creator);
  await page.goto(emails);
  await expect(page.locator('[data-emails-nobody]')).toBeVisible();
});

test('someone who signs up confirms by email, then gets the news', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  const creator = newCreator();
  await signInAs(page, creator);
  const { id, handle } = await livePage(page, request, 'Takes sign-ups');
  const emails = `${APP}/sites/${id}/selling/emails`;
  const run = randomUUID().slice(0, 8);
  const fan = `fan-${run}@example.com`;
  const legal =
    '{"contact":{"email":"seller@example.com","address":"1 Test Street"}}';
  const letterBlock = JSON.stringify({
    id: `letter-${run}`,
    type: 'newsletter-band',
    props: { title: 'My letter' },
  });
  expect(
    (
      await request.post(`${MOCK}/e2e/seller`, {
        data: { workspaceId: id, state: 'ready' },
      })
    ).ok()
  ).toBe(true);
  // The live version gets a newsletter section and the seller's address.
  d1(
    `UPDATE ops_flags SET value = 1 WHERE name = 'selling';
     UPDATE sites SET legal = json('${legal}') WHERE workspace_id = '${id}';
     INSERT INTO versions (site_id, number, snapshot, published_by)
       SELECT site_id, 2, json_set(json_insert(snapshot,
         '$.pages[0].blocks[#]', json('${letterBlock}')),
         '$.legal', json('${legal}')), 'e2e'
       FROM versions WHERE number = 1
       AND site_id = (SELECT id FROM sites WHERE workspace_id = '${id}');
     UPDATE sites SET live_version = 2, selling_allowed = 1
       WHERE workspace_id = '${id}';`
  );
  const sent = async (subject: string) =>
    ((await (await request.get(`${MOCK}/e2e/emails`)).json()) as Sent[]).filter(
      (one) => one.to.email === fan && one.subject.startsWith(subject)
    );

  await page.goto(`${SITES}/${handle}`);
  const letter = page.locator('[data-block="newsletter-band"]');
  await letter.getByRole('textbox').fill(fan);
  await letter.getByRole('button').click();
  await expect(letter).toContainText('check your email and press the link');
  await expectNoA11yViolations(page, '[data-block="newsletter-band"]');
  await expect(async () => {
    expect(await sent('Confirm you want news')).toHaveLength(1);
  }).toPass();

  // Not confirmed yet: there's nobody to write to.
  await page.goto(emails);
  await expect(page.locator('[data-emails-nobody]')).toBeVisible();

  // The link, with no account. Opening it isn't enough.
  const [ask] = await sent('Confirm you want news');
  const link = /https?:\S+\/confirm-news\/[a-f0-9]{32}/.exec(ask.text)?.[0];
  await page.context().clearCookies();
  await page.goto(link ?? '');
  await expect(page.getByRole('heading', { level: 1 })).toContainText(
    'Get news by email from'
  );
  await expectNoA11yViolations(page, 'main');
  await page.getByRole('button', { name: 'Yes, email me news' }).click();
  await expect(page.locator('[data-news-confirmed]')).toContainText(
    'You’ll get news from'
  );

  await signInAs(page, creator);
  await page.goto(emails);
  const who = page.getByLabel('Who gets it');
  await expect(who).toContainText('Everyone who said yes (1)');
  await who.selectOption({ label: 'Signed up on your page (1)' });
  const subject = `Letter ${run}`;
  await page.getByLabel('Subject').fill(subject);
  await page.getByLabel('Message').fill('Hello from my page.');
  await page.getByRole('button', { name: 'Send email' }).click();
  await page
    .locator('#send-buyer-email')
    .getByRole('button', { name: 'Send email' })
    .click();
  await expect(page.locator('[data-buyer-email]')).toContainText(subject);
  d1(
    `UPDATE buyer_emails SET send_after = '2026-01-01T00:00:00.000Z'
       WHERE site_id = (SELECT id FROM sites WHERE workspace_id = '${id}')`
  );
  await expect(async () => {
    await request.get(
      `${SITES}/cdn-cgi/handler/scheduled?cron=${encodeURIComponent('*/5 * * * *')}`
    );
    expect(await sent(subject)).toHaveLength(1);
  }).toPass();
  const [news] = await sent(subject);
  expect(news.text).toContain('you signed up for');
  expect(news.text).toMatch(/\/stop-emails\/[a-f0-9]{32}/);
});
