// The team's email about a reported page (#33). Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  alertConfig,
  alertMessage,
  sendReportAlert,
  type AlertConfig,
} from './report-alert.ts';

const env = {
  BUILDBASE_API_TOKEN: '000000000000000000000abc:secret',
  REPORT_ALERT_TO: 'team@example.com',
};

const urls = {
  serverUrl: 'https://api.console.buildbase.app/',
  appUrl: 'https://app.levuche.com',
};

test('alerts are off until both settings are there', () => {
  assert.equal(alertConfig({}, urls), null);
  assert.equal(
    alertConfig({ REPORT_ALERT_TO: 'team@example.com' }, urls),
    null
  );
  assert.equal(
    alertConfig({ ...env, REPORT_ALERT_TO: 'not an address' }, urls),
    null
  );
  assert.equal(
    alertConfig({ ...env, BUILDBASE_API_TOKEN: 'no-colon' }, urls),
    null
  );
  assert.deepEqual(alertConfig(env, urls), {
    serverUrl: 'https://api.console.buildbase.app',
    token: env.BUILDBASE_API_TOKEN,
    to: 'team@example.com',
    appUrl: 'https://app.levuche.com',
    perDay: 20,
  });
  // The daily cap can be raised, as the end-to-end tests do.
  assert.equal(
    alertConfig({ ...env, REPORT_ALERTS_PER_DAY: '500' }, urls)?.perDay,
    500
  );
  assert.equal(
    alertConfig({ ...env, REPORT_ALERTS_PER_DAY: 'lots' }, urls)?.perDay,
    20
  );
});

test('the email names the site and reason, and links to the staff screen', () => {
  const { subject, text } = alertMessage({
    handle: 'sam',
    reason: 'impersonation',
    openReports: 3,
    appUrl: 'https://app.levuche.com',
  });
  assert.equal(subject, 'Page reported: sam.levuche.page');
  assert.match(text, /Pretending to be someone else/);
  assert.match(text, /3 open reports/);
  assert.match(text, /https:\/\/app\.levuche\.com\/staff/);
  assert.match(
    alertMessage({
      handle: 'sam',
      reason: 'spam',
      openReports: 1,
      appUrl: 'https://app.levuche.com',
    }).text,
    /1 open report\./
  );
});

const config: AlertConfig = {
  serverUrl: 'https://api.example',
  token: 'org:secret',
  to: 'team@example.com',
  appUrl: 'https://app.example',
  perDay: 20,
};
const message = { subject: 'Page reported', text: 'Body' };

test('the alert goes to Buildbase’s email API with the key and an idempotency key', async () => {
  const calls: [string, RequestInit][] = [];
  const ok = await sendReportAlert(
    config,
    message,
    'report-s1-2026-12-01',
    (async (url: string, init: RequestInit) => {
      calls.push([url, init]);
      return new Response('{}', { status: 202 });
    }) as typeof fetch
  );
  assert.equal(ok, true);
  const [[url, init]] = calls;
  assert.equal(url, 'https://api.example/api/v1/server/emails/send');
  const headers = init.headers as Record<string, string>;
  assert.equal(headers.authorization, 'Bearer org:secret');
  assert.equal(headers['idempotency-key'], 'report-s1-2026-12-01');
  assert.deepEqual(JSON.parse(String(init.body)), {
    to: { email: 'team@example.com' },
    subject: 'Page reported',
    text: 'Body',
  });
});

test('a refused or failed send never throws', async () => {
  const quiet = console.error;
  console.error = () => {};
  try {
    assert.equal(
      await sendReportAlert(
        config,
        message,
        'k',
        (async () =>
          new Response('{}', { status: 429 })) as unknown as typeof fetch
      ),
      false
    );
    assert.equal(
      await sendReportAlert(config, message, 'k', (async () => {
        throw new Error('offline');
      }) as unknown as typeof fetch),
      false
    );
  } finally {
    console.error = quiet;
  }
});
