// Forms on a live page (C7): where a form section posts, what the creator
// is sent, and the guard on the webhook. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';

const ui = await import('@levuche/ui');
const {
  adminEmails,
  formAction,
  formBlockId,
  formEmail,
  formWebhookBody,
  formWebhookChanged,
  postFormWebhook,
  sendFormEmail,
  visitorFormProps,
} = await import('./forms.ts');
const { detailsKindOf } = await import('./legal.ts');
const { readyProps } = await import('./blocks.ts');

const ANSWERS = [
  { label: 'Your name', type: 'text' as const, key: 'name', value: 'Asha' },
  { label: 'When suits you?', type: 'choices' as const, value: ['Mon', 'Sat'] },
];

test('a form section posts to its own page, naming its block', () => {
  assert.equal(formAction('b-1'), '?form=b-1');
  const url = new URL('https://sam.levuche.page/book?form=b-1');
  assert.equal(formBlockId(url), 'b-1');
  assert.equal(formBlockId(new URL('https://x.page/?form=a%20b')), null);
  assert.equal(formBlockId(new URL('https://x.page/?form=')), null);
  assert.equal(formBlockId(new URL('https://x.page/?sent=b1'), 'sent'), 'b1');
});

test('only the form just sent shows how it went', () => {
  assert.deepEqual(visitorFormProps('b1'), { action: '?form=b1' });
  const state = {
    blockId: 'b1',
    status: 'error' as const,
    values: { q0: 'A' },
    problems: { q1: 'email' as const },
  };
  assert.deepEqual(visitorFormProps('b1', state), {
    action: '?form=b1',
    status: 'error',
    values: { q0: 'A' },
    problems: { q1: 'email' },
  });
  assert.deepEqual(visitorFormProps('b2', state), { action: '?form=b2' });
});

test('a page with a form asks for a privacy policy, as any form that collects', () => {
  assert.equal(detailsKindOf(ui.blockInfo('form-section')), 'collects');
});

test('the editor keeps where answers go and what opens after', () => {
  const { props, missing } = readyProps('form-section', {
    fields: [{ label: 'Your name', required: true }],
    next: 'https://cal.example.com/me',
    passAnswers: true,
    sendTo: { email: false, webhook: 'https://hooks.example.com/x' },
  });
  assert.deepEqual(missing, []);
  assert.equal(props.next, 'https://cal.example.com/me');
  assert.equal(props.passAnswers, true);
  assert.deepEqual(ui.cleanFormSendTo(props.sendTo), {
    email: false,
    webhook: 'https://hooks.example.com/x',
  });
  // With no question, there's nothing to show.
  assert.ok(readyProps('form-section', {}).missing.length > 0);
});

test('setting, changing or removing a form’s webhook is a change of its own', () => {
  const hook = {
    sendTo: { email: true, webhook: 'https://hooks.example.com/x' },
  };
  assert.equal(formWebhookChanged('form-section', {}, hook), true);
  assert.equal(formWebhookChanged('form-section', hook, {}), true);
  assert.equal(
    formWebhookChanged('form-section', hook, {
      title: 'New',
      sendTo: { email: false, webhook: 'https://hooks.example.com/x' },
    }),
    false
  );
  assert.equal(formWebhookChanged('faq-list', {}, hook), false);
});

test('the email lists every answer, in the form’s order', () => {
  const mail = formEmail({
    site: 'sam.levuche.page',
    pagePath: 'book',
    formTitle: 'Book a call',
    answers: ANSWERS,
    appUrl: 'https://app.levuche.com/',
  });
  assert.equal(mail.subject, 'New answer to Book a call on sam.levuche.page');
  assert.match(mail.text, /answered Book a call on sam\.levuche\.page\/book/);
  assert.match(mail.text, /Your name\nAsha\n\nWhen suits you\?\nMon, Sat/);
  assert.match(mail.text, /https:\/\/app\.levuche\.com\/sites/);
});

test('the webhook gets the answers as JSON', () => {
  assert.deepEqual(
    formWebhookBody({
      id: 'a1',
      site: 'sam.levuche.page',
      pagePath: '',
      blockId: 'b1',
      createdAt: '2026-12-06T10:00:00.000Z',
      answers: ANSWERS,
    }),
    {
      id: 'a1',
      site: 'sam.levuche.page',
      page: '',
      form: 'b1',
      sent_at: '2026-12-06T10:00:00.000Z',
      answers: [
        { question: 'Your name', type: 'text', key: 'name', value: 'Asha' },
        { question: 'When suits you?', type: 'choices', value: ['Mon', 'Sat'] },
      ],
    }
  );
});

test('a webhook is only an https address on the open web, and no redirect is followed', async () => {
  const asked: { url: string; init?: RequestInit }[] = [];
  const fetchFn = (async (url: string, init?: RequestInit) => {
    asked.push({ url, init });
    return new Response(null, { status: url.includes('fail') ? 500 : 204 });
  }) as unknown as typeof fetch;
  for (const bad of [
    'http://hooks.example.com/x',
    'https://localhost/x',
    'https://10.0.0.1/x',
    'https://[::1]/x',
    'https://hooks.internal/x',
    'https://user:pw@hooks.example.com/x',
  ])
    assert.equal(await postFormWebhook(bad, {}, fetchFn), 'failed', bad);
  assert.equal(asked.length, 0);
  assert.equal(
    await postFormWebhook('https://hooks.example.com/x', { a: 1 }, fetchFn),
    'ok'
  );
  assert.equal(asked[0].init?.redirect, 'manual');
  assert.equal(asked[0].init?.body, '{"a":1}');
  assert.equal(
    await postFormWebhook('https://hooks.example.com/fail', {}, fetchFn),
    '500'
  );
  const broken = (async () => {
    throw new Error('down');
  }) as unknown as typeof fetch;
  assert.equal(
    await postFormWebhook('https://hooks.example.com/x', {}, broken),
    'failed'
  );
});

test('the email goes to the page’s admins only, read with the org key', async () => {
  const config = {
    serverUrl: 'https://api.example.com',
    token: 'org:secret',
    appUrl: 'https://app.example.com',
  };
  const asked: { url: string; init?: RequestInit }[] = [];
  const fetchFn = (async (url: string, init?: RequestInit) => {
    asked.push({ url, init });
    if (url.includes('/users'))
      return Response.json({
        docs: [
          { role: 'admin', user: { email: 'owner@example.com' } },
          { role: 'viewer', user: { email: 'viewer@example.com' } },
          { role: 'admin', deleted: true, user: { email: 'gone@example.com' } },
          { role: 'admin', user: { email: 'owner@example.com' } },
        ],
      });
    return new Response(null, { status: 202 });
  }) as unknown as typeof fetch;
  const to = await adminEmails(config, 'ws1', fetchFn);
  assert.deepEqual(to, ['owner@example.com']);
  assert.equal(
    asked[0].url,
    'https://api.example.com/api/workspaces/ws1/users?limit=50'
  );
  assert.equal(
    (asked[0].init?.headers as Record<string, string>).authorization,
    'Bearer org:secret'
  );
  assert.equal(
    await sendFormEmail(
      config,
      to,
      { subject: 's', text: 't' },
      'form-a1',
      fetchFn
    ),
    true
  );
  const send = asked[1];
  assert.equal(send.url, 'https://api.example.com/api/v1/server/emails/send');
  assert.equal(
    (send.init?.headers as Record<string, string>)['idempotency-key'],
    'form-a1-0'
  );
  assert.deepEqual(JSON.parse(String(send.init?.body)).to, {
    email: 'owner@example.com',
  });
  // Buildbase out of reach: no one to email, and nothing thrown.
  const down = (async () =>
    new Response(null, { status: 503 })) as unknown as typeof fetch;
  assert.deepEqual(await adminEmails(config, 'ws1', down), []);
});
