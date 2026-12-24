import { createHash } from 'node:crypto';
import { mintAgentToken } from '@buildbase/sdk/mcp';
import { type APIRequestContext, expect, test } from '@playwright/test';
import { APP, newCreator, newHandle, signInAs } from './live-page';

// The editor's preview draws a page's forms as they'll be on the live page
// (#732): a form section, a contact form and a newsletter sign-up show on
// each screen the preview offers. Pressing send there sends nothing (ui's
// PreviewMode stops it) and the editor says forms send only on the live
// page.

test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'Needs the stand-in Buildbase server and a local database.'
);

const ENDPOINT = `${APP}/mcp`;
const SECRET = 'e2e-agent-signing-secret-not-a-real-one-0000000000';

async function editToken(session: string) {
  const { token } = await mintAgentToken({
    claims: {
      id: createHash('sha256').update(session).digest('hex').slice(0, 24),
      email: 'creator@example.com',
      clientId: 'e2e-agent',
      scope: ['sites:read', 'sites:edit'],
      resource: [ENDPOINT],
      sessionId: session,
    },
    secret: SECRET,
  });
  return token;
}

let callId = 0;
async function tool(
  request: APIRequestContext,
  token: string,
  name: string,
  args: Record<string, unknown>
) {
  const answer = await request.post(ENDPOINT, {
    headers: {
      Accept: 'application/json, text/event-stream',
      'Content-Type': 'application/json',
      'MCP-Protocol-Version': '2025-11-25',
      Authorization: `Bearer ${token}`,
    },
    data: {
      jsonrpc: '2.0',
      id: ++callId,
      method: 'tools/call',
      params: { name, arguments: args },
    },
  });
  expect(answer.status(), name).toBe(200);
  const { result } = await answer.json();
  expect(result.isError ?? false, JSON.stringify(result.content)).toBe(false);
  return result.structuredContent;
}

const FORMS = ['form-section', 'contact-form', 'newsletter-band'];

test('forms draw in the editor preview and say they send only live', async ({
  page,
  request,
}, info) => {
  const session = newCreator();
  await signInAs(page, session);
  await page.goto(`${APP}/new`);
  await page.getByLabel('Page name').fill('Forms');
  await page.getByLabel('Address').fill(newHandle());
  await page.getByRole('button', { name: 'Make the page' }).click();
  await expect(page).toHaveURL(/\/sites\/[^/]+\/edit\?tab=design&start=1$/);
  const id = page.url().split('/sites/')[1].split('/')[0];
  const token = await editToken(session);
  await tool(request, token, 'add_section', {
    site_id: id,
    type: 'form-section',
    settings: {
      title: 'Book a call',
      fields: [
        { label: 'Your name', type: 'text', required: true },
        { label: 'Email', type: 'email', required: true },
        { label: 'What do you need?', type: 'longText' },
      ],
      buttonLabel: 'Pick a time',
    },
  });
  await tool(request, token, 'add_section', {
    site_id: id,
    type: 'contact-form',
    settings: { title: 'Write to me' },
  });
  await tool(request, token, 'add_section', {
    site_id: id,
    type: 'newsletter-band',
    settings: { title: 'My letter' },
  });

  await page.goto(`${APP}/sites/${id}/edit`);
  const editorAt = page.url();
  const preview = page.locator('[data-preview-screen]').first();
  if (!(await preview.isVisible()))
    await page.getByRole('button', { name: 'Preview', exact: true }).click();
  await expect(preview.locator('[data-block="creator-header"]')).toBeVisible();

  // Each form shows, with its questions and button, on every screen the
  // preview offers (the screen buttons show on wide screens only).
  const screens = page.getByRole('group', { name: 'Screen' });
  const names = (await screens.isVisible())
    ? ['Phone', 'Tablet', 'Computer']
    : [null];
  for (const name of names) {
    if (name) {
      await screens.getByRole('button', { name, exact: true }).click();
      await expect(
        screens.getByRole('button', { name, exact: true })
      ).toHaveAttribute('aria-pressed', 'true');
    }
    for (const type of FORMS) {
      const form = preview.locator(`[data-block="${type}"]`);
      await expect(
        form,
        `${type} on ${name ?? info.project.name}`
      ).toBeVisible();
      await expect(form.locator('input, textarea').first()).toBeVisible();
      await expect(form.locator('button[type="submit"]')).toBeVisible();
    }
  }

  // Nothing says so until a send is pressed.
  const note = page.locator('[data-send-note]');
  await expect(note).toHaveText('');

  // Sending a filled-in form from the preview sends nothing and says so.
  const form = preview.locator('[data-block="form-section"]');
  await form.getByLabel('Your name').fill('Asha');
  await form.getByLabel('Email').fill('asha@example.com');
  await form.getByLabel('Email').press('Enter');
  await expect(note).toHaveText(
    'Forms send only on your live page. Nothing was sent from here.'
  );
  await expect(note).toBeVisible();
  expect(page.url()).toBe(editorAt);

  // Pressing a send button from the keyboard (a click on its words opens
  // them for typing instead) says it too, and leaves the editor where it
  // was.
  await page.reload();
  if (!(await preview.isVisible()))
    await page.getByRole('button', { name: 'Preview', exact: true }).click();
  const send = preview.locator(
    '[data-block="newsletter-band"] button[type="submit"]'
  );
  await send.focus();
  await page.keyboard.press('Space');
  await expect(note).toBeVisible();
  expect(page.url()).toBe(editorAt);

  // No answer reached the page's Answers.
  await page.goto(`${APP}/sites/${id}/answers`);
  await expect(page.getByText('asha@example.com')).toHaveCount(0);
});
