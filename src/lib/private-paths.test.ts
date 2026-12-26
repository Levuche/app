import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { getPathMatch } from 'next/dist/shared/lib/router/utils/path-match.js';
import {
  isPrivatePath,
  PRIVATE_PAGE_HEADERS,
  PRIVATE_PAGE_SANDBOX,
  privatePageHeaderRules,
  VIEW_PAGE_SANDBOX,
} from './private-paths.ts';
import { VIEW_FRAME_SANDBOX } from './page-view.ts';

const POLICY =
  "default-src 'self'; script-src 'self' 'unsafe-inline'; frame-ancestors 'none'";

/**
 * The headers a request gets, as Next.js sends them: the app's own first,
 * then every matching rule, the last of a name winning.
 */
function headersFor(address: string, enforced = false) {
  const url = new URL(address, 'https://app.example');
  const sent: Record<string, string> = {
    [enforced
      ? 'Content-Security-Policy'
      : 'Content-Security-Policy-Report-Only']: POLICY,
    'X-Frame-Options': 'DENY',
  };
  for (const rule of privatePageHeaderRules({ policy: POLICY, enforced })) {
    if (!getPathMatch(rule.source)(url.pathname)) continue;
    if (
      rule.has?.some(
        (one) => url.searchParams.get(one.key) !== (one.value ?? null)
      )
    )
      continue;
    for (const { key, value } of rule.headers) sent[key] = value;
  }
  return sent;
}

const PRIVATE = [
  '/draft/abc',
  '/draft/abc/guides',
  '/draft/abc/privacy',
  '/showcase/abc',
  '/showcase/name/code',
  '/showcase/abc?frame=1',
  '/showcase/name/code?frame=1',
  '/view/abc/draft',
  '/view/abc/12/privacy',
  `/stop-emails/${'a'.repeat(32)}`,
  `/stop-emails/${'a'.repeat(32)}/now`,
  `/confirm-news/${'a'.repeat(32)}`,
];

test('every page of a private link sends the private headers', () => {
  for (const address of PRIVATE) {
    assert.ok(isPrivatePath(new URL(address, 'https://x').pathname), address);
    const sent = headersFor(address);
    assert.equal(sent['Cache-Control'], 'private, no-store', address);
    assert.equal(sent['Referrer-Policy'], 'no-referrer', address);
    assert.match(sent['X-Robots-Tag'] ?? '', /noindex/, address);
  }
});

test('a creator’s page is sandboxed, with an origin of its own', () => {
  assert.doesNotMatch(PRIVATE_PAGE_SANDBOX, /allow-same-origin/);
  for (const enforced of [false, true])
    for (const address of [
      '/draft/abc',
      '/draft/abc/privacy',
      '/showcase/abc?frame=1',
      '/showcase/name/code?frame=1',
    ]) {
      const csp = headersFor(address, enforced)['Content-Security-Policy'];
      assert.ok(csp?.includes(PRIVATE_PAGE_SANDBOX), `${address} ${enforced}`);
    }
});

test('where the app’s policy is enforced, the sandbox keeps it', () => {
  const draft = headersFor('/draft/abc', true)['Content-Security-Policy'];
  assert.ok(draft?.startsWith(POLICY), draft);
  const frame = headersFor('/showcase/abc?frame=1', true)[
    'Content-Security-Policy'
  ];
  assert.match(frame ?? '', /^default-src 'self'; script-src/);
});

test('a showcase’s badge and forms stay on the app’s origin; its frame may be framed by the app alone', () => {
  for (const enforced of [false, true]) {
    const shell = headersFor('/showcase/name/code', enforced);
    assert.doesNotMatch(
      Object.values(shell).join(' '),
      /sandbox/,
      `${enforced}`
    );
    assert.equal(shell['X-Frame-Options'], 'DENY');
    const frame = headersFor('/showcase/name/code?frame=1', enforced);
    assert.equal(frame['X-Frame-Options'], 'SAMEORIGIN');
    for (const value of [
      frame['Content-Security-Policy'],
      frame['Content-Security-Policy-Report-Only'],
    ].filter(Boolean)) {
      assert.match(value!, /frame-ancestors 'self'/);
      assert.doesNotMatch(value!, /frame-ancestors 'none'/);
    }
  }
});

test('the Preview screen’s frame: framed by the app alone, its own origin, no forms', () => {
  assert.equal(VIEW_PAGE_SANDBOX, `sandbox ${VIEW_FRAME_SANDBOX}`);
  assert.doesNotMatch(VIEW_PAGE_SANDBOX, /allow-same-origin|allow-forms/);
  for (const enforced of [false, true])
    for (const address of ['/view/abc/draft', '/view/abc/live/privacy']) {
      const sent = headersFor(address, enforced);
      assert.equal(sent['X-Frame-Options'], 'SAMEORIGIN', address);
      const csp = sent['Content-Security-Policy'] ?? '';
      assert.ok(csp.includes(VIEW_PAGE_SANDBOX), `${address} ${csp}`);
      for (const value of [
        csp,
        sent['Content-Security-Policy-Report-Only'],
      ].filter(Boolean)) {
        assert.match(value!, /frame-ancestors 'self'/);
        assert.doesNotMatch(value!, /frame-ancestors 'none'/);
      }
      if (enforced) assert.ok(csp.startsWith("default-src 'self'"), csp);
    }
  // The screen around it is the app's, like any other.
  const screen = headersFor('/sites/abc/view', true);
  assert.equal(screen['X-Frame-Options'], 'DENY');
  assert.equal(screen['Content-Security-Policy'], POLICY);
});

test('build files load from a sandboxed page', () => {
  assert.equal(
    headersFor('/_next/static/media/font.woff2')['Access-Control-Allow-Origin'],
    '*'
  );
  const headers = readFileSync('public/_headers', 'utf8');
  assert.match(
    headers,
    /\/_next\/static\/\*\n( {2}.*\n)* {2}Access-Control-Allow-Origin: \*/
  );
});

test('other pages of the app don’t get them', () => {
  for (const address of ['/', '/drafts', '/sites/abc/edit', '/showcases']) {
    const sent = headersFor(address, true);
    assert.equal(sent['Cache-Control'], undefined, address);
    assert.equal(sent['Content-Security-Policy'], POLICY, address);
    assert.equal(sent['X-Frame-Options'], 'DENY', address);
  }
  assert.equal(PRIVATE_PAGE_HEADERS.length, 3);
});
