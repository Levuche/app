import { createHash, randomUUID } from 'node:crypto';
import { join } from 'node:path';
import {
  type APIRequestContext,
  expect,
  type Page,
  type TestInfo,
  test,
} from '@playwright/test';
import {
  membershipText,
  type MembershipTerms,
} from '../src/lib/selling/memberships';
import { expectNoA11yViolations } from './a11y';
import { CALL_ITEM_TYPE } from './stand-in-selling.mjs';
import { d1 } from './database';
import {
  APP,
  livePage,
  MOCK,
  newCreator,
  setRole,
  signInAs,
  SITES,
} from './live-page';

// A membership (#346) from start to finish: a fan picks a tier and joins
// (#382), opens the members area (#383), moves up, cancels and keeps it
// (#384), and the creator sees and ends it in Selling > Members (#386).
// Against the stand-in Buildbase (e2e/stand-in-memberships.mjs), on a
// desktop and a phone. Skipped on a deployed preview. Every name and amount
// here is made up.
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'Needs the stand-in Buildbase server, a local database and the sites Worker.'
);

/** The stand-in's user behind a session (mock-buildbase.mjs). */
const userIdOf = (session: string) =>
  createHash('sha256').update(session).digest('hex').slice(0, 24);

/** e2e-1's text hash in e2e.env, as seller-terms.spec.ts has it. */
const E2E_1_TEXT =
  'bd4cd930be4831ecf7249cb6475f53639e06f0ce947d72b0405d84f90e35ae4f';

async function post(request: APIRequestContext, path: string, data: object) {
  const answer = await request.post(`${MOCK}${path}`, { data });
  expect(answer.ok(), path).toBe(true);
  return answer.json();
}

/** The stand-in's prices are named by what they cost. */
const price = (tier: number, period: 'month' | 'year', amount: number) => ({
  variantId: `tier-${tier}-${period}`,
  priceId: `usd-${amount}`,
  amount,
});
const TERMS: MembershipTerms = {
  trialDays: 7,
  tiers: [
    {
      id: 't1',
      name: 'Fan',
      perks: ['A post a week'],
      month: price(1, 'month', 500),
      year: price(1, 'year', 5000),
    },
    {
      id: 't2',
      name: 'Friend',
      perks: [],
      month: price(2, 'month', 1500),
    },
  ],
};

/**
 * A page that can sell, with a membership of two tiers on sale and three
 * sections: for everyone, for all members and for the higher tier. As a Put
 * on sale press and a publish leave it, made in the database, since no test
 * agrees to the Seller terms (buy.spec.ts).
 */
async function selling(page: Page, request: APIRequestContext, name: string) {
  const creator = newCreator();
  await signInAs(page, creator);
  const { id, handle } = await livePage(page, request, name);
  await post(request, '/e2e/seller', { workspaceId: id, state: 'ready' });
  const { item } = await post(request, '/e2e/item', {
    workspaceId: id,
    title: 'Test club',
    membership: {
      trialDays: TERMS.trialDays,
      tiers: TERMS.tiers.map(({ name, perks, month, year }) => ({
        name,
        month: month.amount,
        ...(year ? { year: year.amount } : {}),
        ...(perks.length ? { perks } : {}),
      })),
    },
  });
  const site = `(SELECT id FROM sites WHERE workspace_id = '${id}')`;
  const { variantId, priceId, amount } = TERMS.tiers[0].month;
  const blockId = `join-${randomUUID().slice(0, 8)}`;
  const confirmation = randomUUID();
  const blocks = [
    {
      id: blockId,
      type: 'pricing-table',
      props: {
        title: 'Test club',
        sell: { itemId: item._id, variantId, priceId },
      },
    },
    ...Object.entries({
      'For everyone': {},
      'Only for members': { membersOnly: 'all' },
      'Only for friends': { membersOnly: 't2' },
    }).map(([text, props]) => ({
      id: `text-${randomUUID().slice(0, 8)}`,
      type: 'text-block',
      props: { text, ...props },
    })),
  ];
  const added = blocks.map(
    (block) => `'$.pages[0].blocks[#]', json('${JSON.stringify(block)}')`
  );
  const legal = JSON.stringify({
    contact: { email: 'seller@example.com', address: '1 Test Street' },
    terms: 'https://seller.example/terms',
    refund: 'https://seller.example/refund',
  });
  d1(
    `INSERT INTO consents (id, site_id, user_id, kind, doc_slug, version,
       text_hash, via)
       SELECT '${randomUUID()}', id, '${userIdOf(creator)}', 'seller-terms',
         'seller-terms', 'e2e-1', '${E2E_1_TEXT}', 'dashboard'
       FROM sites WHERE workspace_id = '${id}';
     INSERT INTO versions (site_id, number, snapshot, published_by)
       SELECT site_id, 2,
         json_set(json_insert(snapshot, ${added.join(', ')}),
           '$.legal', json('${legal}')), 'e2e'
       FROM versions WHERE site_id = ${site} AND number = 1;
     INSERT INTO sale_confirmations (id, site_id, block_id, item_id,
       variant_id, price_id, amount, currency, type_key, fee_rule_hash,
       terms_version, user_id, membership)
       VALUES ('${confirmation}', ${site}, '${blockId}', '${item._id}',
       '${variantId}', '${priceId}', ${amount}, 'usd', 'membership',
       '${'a'.repeat(64)}', 'e2e-1', 'e2e', '${membershipText(TERMS)}');
     INSERT INTO version_sales (site_id, version, confirmation_id)
       VALUES (${site}, 2, '${confirmation}');
     UPDATE sites SET live_version = 2, selling_allowed = 1
       WHERE id = ${site};
     UPDATE ops_flags SET value = 1 WHERE name = 'selling';`
  );
  return {
    id,
    creator,
    handle,
    home: `${SITES}/${handle}`,
    members: `${APP}/sites/${id}/selling/members`,
    buy: `${SITES}/${handle}/buy/${blockId}`,
  };
}

/** The sign-in links used: each one works once. */
const used = new Set<string>();

/** Signs a buyer in on a page with the link it emails them. */
async function signInOn(
  page: Page,
  request: APIRequestContext,
  { home, handle }: { home: string; handle: string },
  email: string
) {
  await page.goto(`${home}/access`);
  await page.getByLabel('Your email').fill(email);
  await page.getByRole('button', { name: 'Email me a link' }).click();
  let path = '';
  await expect
    .poll(async () => {
      const sent = (await (await request.get(`${MOCK}/e2e/emails`)).json()) as {
        to: { email: string };
        text?: string;
      }[];
      path =
        sent
          .filter((one) => one.to.email === email)
          .map((one) => /\/[\w-]+\/access\/[0-9a-f]+/.exec(one.text ?? '')?.[0])
          .find((link) => link && !used.has(link)) ?? '';
      return path;
    })
    .toContain(`/${handle}/access/`);
  used.add(path);
  await page.goto(`${SITES}${path}`);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page).toHaveURL(`${home}/account`);
}

/**
 * Kept with the help guides' pictures (ci.yml), to look at each screen at
 * the sizes a review wants, in light and dark. Once, on the desktop run.
 */
async function shoot(page: Page, info: TestInfo, name: string) {
  if (info.project.name !== 'desktop') return;
  const was = page.viewportSize();
  for (const [width, colorScheme] of [
    [320, 'light'],
    [390, 'light'],
    [390, 'dark'],
    [820, 'light'],
    [1440, 'light'],
    [1440, 'dark'],
  ] as const) {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme });
    // Nothing runs off the side of the screen.
    expect
      .soft(
        await page.evaluate(() => document.documentElement.scrollWidth),
        `${name} at ${width} px`
      )
      .toBeLessThanOrEqual(width);
    await page.screenshot({
      path: join(
        'test-results/help-pictures/memberships',
        `${name}-${width}-${colorScheme}.png`
      ),
      fullPage: true,
    });
  }
  await page.emulateMedia({ colorScheme: null });
  if (was) await page.setViewportSize(was);
}

test('a fan joins, reads what members read, moves up and cancels; the creator sees them (#346)', async ({
  page,
  request,
}, info) => {
  test.setTimeout(180_000);
  page.setDefaultTimeout(20_000);
  const sold = await selling(page, request, 'Test club page');
  const { creator, home, buy, members } = sold;
  const email = `fan-${randomUUID().slice(0, 8)}@example.com`;
  const shot = (name: string) => shoot(page, info, name);

  // The page shows its tiers, and never what only members see.
  await page.context().clearCookies();
  await page.goto(home);
  const main = page.locator('main');
  await expect(page.locator('body')).toContainText('For everyone');
  await expect(page.locator('body')).toContainText('$5/ month');
  expect(await page.content()).not.toContain('Only for');
  await shot('page');
  await page.goto(`${home}/members`);
  await expect(page.locator('[data-members="closed"]')).toBeVisible();
  expect(await page.content()).not.toContain('Only for');
  await expectNoA11yViolations(page);
  await shot('closed');

  // Nothing starts without a tier and the yes to paying again.
  await page.goto(buy);
  await expect(main).toContainText('after 7 free days');
  await expect(main).toContainText('Cancel any time');
  await expectNoA11yViolations(page);
  await shot('buy');
  await page.getByLabel('Your name').fill('Test Fan');
  await page.getByLabel('Your email').fill(email);
  await page.getByRole('radio', { name: /Fan, by the month/ }).check();
  await page.getByRole('checkbox', { name: /I agree to pay/ }).check();
  await page.getByRole('button', { name: 'Continue to payment' }).click();
  await page.getByRole('button', { name: /^Pay/ }).click();

  // The order says when it's paid next, and where members go.
  const part = page.locator('[data-order-membership]');
  await expect(part).toContainText('It’s free until');
  await expect(part).toContainText(
    '$5 a month, plus any tax, until you cancel'
  );
  await expect(main).toContainText('Welcome in.');
  await expectNoA11yViolations(page);
  await shot('order');

  // Signed in, the members area opens with this tier's sections only.
  await signInOn(page, request, sold, email);
  await shot('account');
  await page.goto(`${home}/members`);
  await expect(page.locator('[data-members="open"]')).toBeVisible();
  await expect(page.locator('body')).toContainText('Only for members');
  expect(await page.content()).not.toContain('Only for friends');
  await expectNoA11yViolations(page);
  await shot('area');

  // Moving up says what it costs before it does it.
  await page.getByRole('link', { name: 'Manage your membership' }).click();
  await expect(page.locator('[data-membership="trial"]')).toBeVisible();
  await expectNoA11yViolations(page);
  await shot('membership');
  await page.getByRole('button', { name: 'Switch to Friend' }).click();
  await expect(page.locator('[data-charge-today]')).toHaveText('Nothing today');
  await expectNoA11yViolations(page);
  await shot('move');
  await page.getByRole('button', { name: 'Switch to Friend' }).click();
  await expect(page.locator('[data-member-note="moved"]')).toBeVisible();
  await page.getByRole('link', { name: 'Open the members area' }).click();
  await expect(page.locator('body')).toContainText('Only for friends');

  // Cancelled, they keep it until it ends, and can take that back.
  await page.getByRole('link', { name: 'Manage your membership' }).click();
  await page
    .getByRole('button', { name: 'Cancel at the end of this period' })
    .click();
  await expect(page.locator('[data-membership="ending"]')).toBeVisible();
  await expect(page.locator('[data-member-note="cancelled"]')).toBeVisible();
  await expectNoA11yViolations(page);
  await shot('cancelled');
  const mine = page.url();
  await page.getByRole('button', { name: 'Keep my membership' }).click();
  await expect(page.locator('[data-member-note="kept"]')).toBeVisible();
  await expect(page.locator('[data-membership="trial"]')).toBeVisible();

  // A refused card says so where they manage it, with a link to pay.
  const orderId = new URL(mine).searchParams.get('order');
  const stands = (fields: object) =>
    post(request, '/e2e/membership', { orderId, ...fields });
  await stands({
    status: 'past_due',
    latestInvoiceUrl: 'https://invoice.stripe.com/i/made-up',
  });
  await page.goto(mine);
  await expect(page.locator('[data-payment-failed]')).toBeVisible();
  await expect(page.locator('[data-member-note]')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Pay now' })).toHaveAttribute(
    'href',
    'https://invoice.stripe.com/i/made-up'
  );
  await expectNoA11yViolations(page);
  await shot('refused');
  await stands({ status: 'trialing', latestInvoiceUrl: null });

  // The creator sees who joined and what they pay, and ends it.
  await signInAs(page, creator);
  // The look at the live page draws it on sale, with links that go nowhere.
  await page.goto(`${APP}/view/${sold.id}/live`);
  await expect(page.locator('a[href*="/live#preview"]').first()).toBeVisible();
  await expect(page.getByText('Not on sale right now')).toHaveCount(0);
  await page.goto(members);
  const row = page.locator('[data-member]');
  await expect(row).toHaveCount(1);
  await expect(row).toContainText('Test Fan');
  await expect(row).toContainText('Friend');
  await expect(row).toContainText('$15 a month');
  await expect(row.locator('[data-member-group="trial"]')).toBeVisible();
  await expectNoA11yViolations(page, '[data-selling-screen]');
  await shot('members');
  await row.getByRole('button', { name: 'End Test Fan’s membership' }).click();
  const sheet = page.getByRole('dialog', { name: 'End this membership?' });
  await expectNoA11yViolations(page, '#member-end');
  await shot('end');
  // Its order says what was paid: nothing yet, so there's nothing to refund.
  await sheet.getByRole('link', { name: 'their order' }).click();
  await expect(page.locator('[data-order-refund]')).toContainText(
    'Nothing has been paid yet'
  );
  await expect(page.locator('[data-order-sheet]')).toContainText(
    '$5 the first time'
  );
  await expect(page.locator('[data-order-sheet-status]')).toHaveText('Joined');
  await expectNoA11yViolations(page, '#order-sheet');
  await shot('order-sheet');
  await page.goto(members);
  await row.getByRole('button', { name: 'End Test Fan’s membership' }).click();
  await sheet.getByRole('button', { name: 'End it now' }).click();
  await expect(row.locator('[data-member-group="ended"]')).toBeVisible();

  // Ended, the members area is closed to them.
  await page.context().clearCookies();
  await signInOn(page, request, sold, email);
  await page.goto(`${home}/members`);
  await expect(page.locator('[data-members="closed"]')).toBeVisible();
  expect(await page.content()).not.toContain('Only for');
  await page.goto(mine);
  await expect(page.locator('[data-membership="ended"]')).toBeVisible();
  await expectNoA11yViolations(page);
});

/**
 * The stand-in lists no item types, so only this page offers memberships,
 * and opens their form.
 */
async function offerMemberships(page: Page) {
  const type = { key: 'membership', name: 'Membership' };
  await page.route('**/api/v1/public/item-types', (route) =>
    route.fulfill({
      json: {
        itemTypes: [
          {
            ...CALL_ITEM_TYPE,
            ...type,
            definition: { ...CALL_ITEM_TYPE.definition, ...type },
          },
        ],
      },
      headers: {
        'access-control-allow-origin': APP,
        'access-control-allow-credentials': 'true',
      },
    })
  );
}

/** Someone joins at the first tier; their order's id. */
async function joinAsFan(
  page: Page,
  request: APIRequestContext,
  sold: Awaited<ReturnType<typeof selling>>,
  paid: object[]
) {
  await page.context().clearCookies();
  await page.goto(sold.buy);
  await page.getByLabel('Your name').fill('Test Fan');
  await page
    .getByLabel('Your email')
    .fill(`fan-${randomUUID().slice(0, 8)}@example.com`);
  await page.getByRole('radio', { name: /Fan, by the month/ }).check();
  await page.getByRole('checkbox', { name: /I agree to pay/ }).check();
  await page.getByRole('button', { name: 'Continue to payment' }).click();
  await page.getByRole('button', { name: /^Pay/ }).click();
  await expect(page.locator('[data-order-membership]')).toBeVisible();
  await signInAs(page, sold.creator);
  await page.goto(sold.members);
  await page.getByRole('button', { name: 'End Test Fan’s membership' }).click();
  const href = await page
    .locator('#member-end')
    .getByRole('link', { name: 'their order' })
    .getAttribute('href');
  const orderId = /order=([a-f0-9]{24})/.exec(href ?? '')?.[1];
  expect(orderId).toBeTruthy();
  await post(request, '/e2e/membership', {
    orderId,
    status: 'active',
    trialEnd: null,
    paid,
  });
  return orderId!;
}

test('a creator gives one month back, then ends a membership with its members (#386)', async ({
  page,
  request,
}, info) => {
  test.setTimeout(150_000);
  page.setDefaultTimeout(20_000);
  const sold = await selling(page, request, 'Ending club page');
  const month = (index: number, kind: string, on: number) => ({
    index,
    kind,
    amount: 500,
    paidAt: `2026-0${on}-05T09:00:00.000Z`,
  });
  const orderId = await joinAsFan(page, request, sold, [
    month(0, 'full', 1),
    month(1, 'renewal', 2),
    month(2, 'renewal', 3),
  ]);
  const store = `${APP}/sites/${sold.id}/selling`;

  // Each month paid can go back alone, and says what that does.
  await page.goto(`${store}/orders?order=${orderId}`);
  const payments = page.locator('[data-order-payment]');
  await expect(payments).toHaveCount(3);
  const ask = page.locator('[data-order-refund-confirm]');
  await payments.nth(2).locator('[data-order-payment-refund]').click();
  await expect(ask).toContainText('the payment they joined with');
  await ask.getByRole('button', { name: 'Keep the order' }).click();
  await payments.nth(1).locator('[data-order-payment-refund]').click();
  await expect(ask).toContainText('It doesn’t end their membership');
  await expect(ask).toHaveCount(1);
  await expectNoA11yViolations(page, '#order-sheet');
  await shoot(page, info, 'refund-one');
  await ask.locator('[data-order-refund-send]').click();
  await expect(payments.nth(1)).toContainText('$5 refunded');
  await expect(payments.nth(0)).not.toContainText('refunded');
  await expect(ask).toHaveCount(0);
  // The latest month is still there to give back, on its own button too.
  await expect(page.locator('[data-order-refund-start]')).toHaveText(
    'Refund $5'
  );

  // Off sale: asked first, since someone pays for it.
  await offerMemberships(page);
  await page.goto(`${store}/products`);
  await page
    .getByRole('button', { name: /Test club/ })
    .first()
    .click();
  await page.locator('[data-membership-archive]').click();
  const off = page.getByRole('dialog', { name: 'Take it off sale?' });
  await expect(off).toContainText('1 person is a member and pays for it.');
  const box = off.getByRole('checkbox', { name: 'End their memberships too' });
  await expect(box).toBeChecked();
  await expectNoA11yViolations(page, '#membership-off');
  await shoot(page, info, 'off-sale');
  await box.uncheck({ force: true });
  await expect(off).toContainText('They stay members and go on paying');
  await off.getByRole('button', { name: 'Keep it on sale' }).click();
  await expect(off).toBeHidden();
  await page.locator('[data-membership-archive]').click();
  await expect(box).toBeChecked();
  await off.locator('[data-membership-off-go]').click();
  await expect(page.getByRole('status').first()).toContainText(
    '1 membership is ending'
  );
  await expect(page.locator('[data-membership-publish]')).toBeVisible();
  await page.goto(sold.members);
  await expect(page.locator('[data-member-group="ending"]')).toBeVisible();
});

test('the team takes a page down and ends its memberships at once (#386)', async ({
  page,
  request,
}, info) => {
  test.setTimeout(150_000);
  page.setDefaultTimeout(20_000);
  const sold = await selling(page, request, 'Taken down club');
  await joinAsFan(page, request, sold, [
    { index: 0, kind: 'full', amount: 500, paidAt: '2026-01-05T09:00:00.000Z' },
  ]);
  d1(
    `INSERT INTO reports (id, site_id, handle, reason, version, snapshot, visitor)
       SELECT '${randomUUID()}', s.id, '${sold.handle}', 'spam', v.number,
         v.snapshot, '${randomUUID()}'
       FROM sites s JOIN versions v ON v.site_id = s.id AND v.number = 2
       WHERE s.workspace_id = '${sold.id}';`
  );
  // In STAFF_USER_IDS in e2e/e2e.env.
  await signInAs(page, 'e2e-staff');
  await page.goto(`${APP}/staff?q=${sold.handle}`);
  const reported = page.locator(`[data-reported="${sold.handle}"]`);
  await reported.getByRole('button', { name: `Pause ${sold.handle}` }).click();
  await expect(page.getByRole('status').first()).toHaveText(
    'The site is paused. Its creator sees why.'
  );
  // Paused without it, its members still pay: the team can end them after.
  await page.goto(`${APP}/staff?q=${sold.handle}`);
  const paused = page.locator(`[data-paused="${sold.handle}"]`);
  const end = paused.locator('[data-end-members]');
  await expect(end).toContainText('Nothing is refunded by this');
  await expectNoA11yViolations(page);
  await shoot(page, info, 'staff-end');
  await end.getByRole('checkbox').check({ force: true });
  await end.getByRole('button', { name: 'End its memberships now' }).click();
  await expect(page.getByRole('status').first()).toHaveText(
    'The memberships are ended.'
  );
  await page.goto(`${APP}/staff?q=${sold.handle}`);
  await expect(paused.locator('[data-members-ended]')).toBeVisible();
  await expect(end).toHaveCount(0);
  await signInAs(page, sold.creator);
  await page.goto(sold.members);
  await expect(page.locator('[data-member-group="ended"]')).toBeVisible();
});

test('only the owner and admins see a page’s members (#386)', async ({
  page,
  request,
}) => {
  test.setTimeout(90_000);
  const { id, members } = await selling(page, request, 'Members by role');
  for (const role of ['admin', 'editor', 'viewer'] as const) {
    const teammate = newCreator();
    await setRole(request, id, teammate, role);
    await signInAs(page, teammate);
    await page.goto(members);
    if (role === 'admin') {
      await expect(page.locator('[data-members]')).toBeVisible();
      continue;
    }
    await expect(page.locator('[data-members]')).toHaveCount(0);
    await expect(page.locator('[data-sub-menu-item="members"]')).toHaveCount(0);
  }
});

test('a creator makes a membership, adds it to the page and picks who sees a section (#382, #383)', async ({
  page,
  request,
}, info) => {
  test.setTimeout(120_000);
  page.setDefaultTimeout(20_000);
  const { id } = await selling(page, request, 'A new club');
  await offerMemberships(page);
  await page.goto(`${APP}/sites/${id}/selling/products`);
  await page.locator('[data-products-new-membership]').click();
  const form = page.locator('[data-membership-form]');
  await form.locator('[data-membership-name]').fill('Studio club');
  const save = form.locator('[data-membership-save]');
  await save.click();
  await expect(form.locator('[data-membership-fix]')).toBeVisible();
  await form.locator('[data-membership-tier-name]').fill('Fan');
  await form.locator('[data-membership-month]').fill('5');
  await form.locator('[data-membership-year]').fill('50');
  await form.locator('[data-membership-perks]').fill('A post a week');
  await form.locator('[data-membership-add]').click();
  const second = form.locator('[data-membership-tier]').nth(1);
  await second.locator('[data-membership-tier-name]').fill('Friend');
  await second.locator('[data-membership-month]').fill('15');
  await form.locator('[data-membership-trial-on]').check();
  await form.locator('[data-membership-trial]').fill('7');
  await page.waitForLoadState('networkidle');
  await expectNoA11yViolations(page);
  await shoot(page, info, 'form');
  const sent = page.waitForRequest(
    (one) =>
      one.method() === 'POST' && one.url().endsWith(`/workspaces/${id}/items`)
  );
  await save.click();
  const made = (await sent).postDataJSON() as {
    typeKey: string;
    variants: {
      prices: { amount: number; recurring: { interval: string } }[];
    }[];
  };
  expect(made.typeKey).toBe('membership');
  expect(
    made.variants.map(({ prices: [one] }) => [
      one.amount,
      one.recurring.interval,
    ])
  ).toEqual([
    [500, 'month'],
    [5000, 'year'],
    [1500, 'month'],
  ]);

  // A section for members only is said to be so.
  await page.goto(`${APP}/sites/${id}/edit`);
  await page
    .getByRole('button', { name: 'Add a section', exact: true })
    .click();
  const sheet = page.getByRole('dialog', {
    name: 'Add a section',
    exact: true,
  });
  await sheet.locator('[data-section="text-block"]').click();
  await expect(sheet).toBeHidden();
  await expect(page.locator('[data-save]')).toHaveText('Saved');
  const text = page.locator('button[aria-controls^="section-"]', {
    hasText: 'Text',
  });
  if ((await text.getAttribute('aria-expanded')) !== 'true') await text.click();
  await page
    .getByLabel('Who sees it', { exact: true })
    .selectOption({ label: 'All members' });
  await expect(page.locator('[data-save]')).toHaveText('Saved');
  await expect(page.locator('body')).toContainText(
    'Only for members: All members'
  );
  await page.waitForLoadState('networkidle');
  await expect(page).toHaveTitle(/\S/);
  await expectNoA11yViolations(page);
  await shoot(page, info, 'who-sees');
  // The Membership section, before one is picked.
  await page
    .getByRole('button', { name: 'Add a section', exact: true })
    .click();
  await sheet.locator('[data-section="pricing-table"]').click();
  await expect(sheet).toBeHidden();
  await expect(page.locator('[data-save]')).toHaveText('Saved');
  await page.waitForLoadState('networkidle');
  await shoot(page, info, 'section');
  // See what buyers see (#189): the plans, how they renew, and what each
  // payment leaves, under the section's own name.
  await page
    .getByLabel('Product', { exact: true })
    .selectOption({ label: 'Test club · From $5 a month' });
  await expect(page.locator('[data-save]')).toHaveText('Saved');
  await page.getByRole('link', { name: 'See what buyers see' }).click();
  const preview = page.locator('[data-buyer-preview]');
  await expect(preview).toContainText('Your Membership section');
  const checkout = preview.locator('[data-preview-step="checkout"]');
  await expect(checkout).toContainText('until I cancel');
  await expect(checkout).toContainText('Friend');
  await expect(checkout).not.toContainText('used only for this order');
  await expect(preview.locator('[data-plan-split]')).toHaveCount(3);
  await expectNoA11yViolations(page);
  await shoot(page, info, 'buyers');
});
