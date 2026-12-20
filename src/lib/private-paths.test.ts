import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getPathMatch } from 'next/dist/shared/lib/router/utils/path-match.js';
import {
  isPrivatePath,
  PRIVATE_PAGE_HEADERS,
  privatePageHeaderRules,
} from './private-paths.ts';

const headersFor = (pathname: string) =>
  privatePageHeaderRules()
    .filter((rule) => getPathMatch(rule.source)(pathname))
    .flatMap((rule) => rule.headers);

test('every page of a private link sends the private headers', () => {
  for (const pathname of [
    '/draft/abc',
    '/draft/abc/guides',
    '/draft/abc/privacy',
    '/showcase/abc',
    '/showcase/name/code',
  ]) {
    assert.ok(isPrivatePath(pathname), pathname);
    const sent = Object.fromEntries(
      headersFor(pathname).map(({ key, value }) => [key, value])
    );
    assert.equal(sent['Cache-Control'], 'private, no-store', pathname);
    assert.equal(sent['Referrer-Policy'], 'no-referrer', pathname);
    assert.match(sent['X-Robots-Tag'] ?? '', /noindex/, pathname);
  }
});

test('other pages of the app don’t get them', () => {
  for (const pathname of ['/', '/drafts', '/sites/abc/edit', '/showcases'])
    assert.deepEqual(headersFor(pathname), [], pathname);
  assert.equal(PRIVATE_PAGE_HEADERS.length, 3);
});
