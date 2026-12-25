// Which failed agent calls are logged as errors, and so raise an alert
// (docs/DEPLOY.md, "Error alerts"). Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { McpToolError } from '@buildbase/sdk/mcp';
import { logFailedCall } from './call-log.ts';

const call = { method: 'tools/call', tool: 'upload_picture' };

/** The level a failure is logged at, and the line. */
function logged(
  t: { mock: typeof import('node:test').mock },
  error: Error
): [string, Record<string, unknown>] {
  const lines: [string, string][] = [];
  const warn = t.mock.method(console, 'warn', (line: string) =>
    lines.push(['warn', line])
  );
  const fail = t.mock.method(console, 'error', (line: string) =>
    lines.push(['error', line])
  );
  logFailedCall(error, call);
  warn.mock.restore();
  fail.mock.restore();
  assert.equal(lines.length, 1);
  return [lines[0][0], JSON.parse(lines[0][1])];
}

test('an agent told no is a warning, so it raises no alert', (t) => {
  for (const code of [
    'invalid_arguments',
    'not_found',
    'forbidden',
    'not_now',
    'not_available',
    'rate_limited',
  ]) {
    const [level, line] = logged(
      t,
      new McpToolError('Picture size doesn’t fit', { code })
    );
    assert.equal(level, 'warn', code);
    assert.deepEqual(line, {
      message: 'Agent call refused',
      ...call,
      error: 'Picture size doesn’t fit',
    });
  }
});

test('a fault of Levuche or a service it uses is an error', (t) => {
  for (const error of [
    new Error('D1_ERROR: no such table'),
    new McpToolError('Can’t reach the products', { code: 'upstream_error' }),
    new McpToolError('Pictures can’t be kept here', {
      code: 'not_available',
      status: 503,
    }),
    new McpToolError('Upstream', { status: 503 }),
    new McpToolError('No code given'),
  ]) {
    const [level, line] = logged(t, error);
    assert.equal(level, 'error', error.message);
    assert.equal(line.message, 'Agent call failed');
  }
});
