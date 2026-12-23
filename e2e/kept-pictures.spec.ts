// Copying the pictures from other sites on pages published before they
// were copied at publish (POST /api/staff/kept-pictures): a Levuche admin
// only, and a count unless asked to check or run. The copying and the
// check themselves are tested in
// src/lib/kept-pictures.test.ts; a real run isn't made here, since it goes
// over every live page, other tests' pages included.
import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { APP, newCreator, signInAs } from './live-page';

const ROUTE = `${APP}/api/staff/kept-pictures`;

test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'Needs the stand-in Buildbase server for its team and admin sign-ins.'
);
const ADMIN = 'e2e-staff';

test('only a Levuche admin may copy the pictures of pages already live', async ({
  page,
  request,
}) => {
  expect((await request.post(ROUTE, { data: {} })).status()).toBe(401);

  await signInAs(page, newCreator());
  const creator = await page.request.post(ROUTE, { data: { run: true } });
  expect(creator.status()).toBe(403);

  // A team member who isn't an admin.
  await signInAs(page, `e2e-domain-ok-${randomUUID()}`);
  const member = await page.request.post(ROUTE, { data: { run: true } });
  expect(member.status()).toBe(403);
  expect(await member.json()).toEqual({
    error: 'Only a Levuche admin can do this.',
  });
  // Nor may they check, which fetches every page's pictures.
  const checking = await page.request.post(ROUTE, { data: { check: true } });
  expect(checking.status()).toBe(403);

  // From another site, even for an admin.
  await signInAs(page, ADMIN);
  const crossSite = await page.request.post(ROUTE, {
    headers: {
      Origin: 'https://elsewhere.example',
      'Content-Type': 'application/json',
    },
    data: { run: true },
  });
  expect(crossSite.status()).toBe(403);
});

test('an admin’s call is a dry run unless asked, a few pages at a time', async ({
  page,
}) => {
  await signInAs(page, ADMIN);
  const first = await page.request.post(ROUTE, { data: { limit: 1 } });
  expect(first.status()).toBe(200);
  const body = await first.json();
  expect(body.run).toBe(false);
  expect(body.check).toBe(false);
  expect(Array.isArray(body.sites)).toBe(true);
  expect(body.sites.length).toBeLessThanOrEqual(1);
  for (const site of body.sites) {
    expect(site).toEqual({
      siteId: expect.any(String),
      version: expect.any(Number),
      outside: expect.any(Number),
      kept: 0,
      missed: 0,
      left: [],
    });
  }
  // The next call goes on after the last page; more than ten at once is
  // never asked of it.
  if (body.next) {
    const next = await page.request.post(ROUTE, {
      data: { after: body.next, limit: 500 },
    });
    const more = await next.json();
    expect(more.sites.length).toBeLessThanOrEqual(10);
    for (const site of more.sites) expect(site.siteId > body.next).toBe(true);
  }
});

test('an admin asks for a run or a check, never both at once', async ({
  page,
}) => {
  await signInAs(page, ADMIN);
  const both = await page.request.post(ROUTE, {
    data: { run: true, check: true, limit: 1 },
  });
  expect(both.status()).toBe(400);
  expect(await both.json()).toEqual({ error: 'Send run or check, not both.' });
});
