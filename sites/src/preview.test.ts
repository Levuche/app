// Preview links' addresses and headers on the Worker (preview.ts). Run
// with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PREVIEW_SANDBOX, previewAt, previewHeaders } from './preview.ts';
import { SECURITY_HEADERS } from './visitor.ts';

const code = 'k'.repeat(32);
const prod = { SITES_DOMAIN: 'levuche.page' };
const dev = { ...prod, SITES_PATH_HOST: 'sites-dev.levuche.com' };

test('a preview is read on levuche.page itself and the dev host only', () => {
  assert.deepEqual(
    previewAt(new URL(`https://levuche.page/preview/Maya/${code}`), prod),
    {
      handle: 'maya',
      code,
      path: '',
      base: `https://levuche.page/preview/maya/${code}`,
    }
  );
  assert.deepEqual(
    previewAt(
      new URL(`https://sites-dev.levuche.com/preview/maya/${code}/privacy`),
      dev
    ),
    {
      handle: 'maya',
      code,
      path: 'privacy',
      base: `https://sites-dev.levuche.com/preview/maya/${code}`,
    }
  );
  // A page's own address, a domain, or another path: not a preview.
  for (const address of [
    `https://maya.levuche.page/preview/maya/${code}`,
    `https://www.example.com/preview/maya/${code}`,
    'https://levuche.page/',
    'https://levuche.page/previews/maya',
  ])
    assert.equal(previewAt(new URL(address), dev), null, address);
  // The dev host isn't one on production.
  assert.equal(
    previewAt(
      new URL(`https://sites-dev.levuche.com/preview/maya/${code}`),
      prod
    ),
    null
  );
  // A code or name that can't be one finds nothing.
  assert.equal(
    previewAt(new URL('https://levuche.page/preview/maya/short'), prod)?.code,
    ''
  );
  assert.equal(
    previewAt(new URL(`https://levuche.page/preview/a b/${code}`), prod)
      ?.handle,
    ''
  );
});

test('a preview is never kept or listed, sends no form and has its own origin', () => {
  const sent = previewHeaders(new Headers(SECURITY_HEADERS));
  assert.equal(sent.get('Cache-Control'), 'no-store');
  assert.equal(sent.get('Referrer-Policy'), 'no-referrer');
  assert.match(sent.get('X-Robots-Tag') ?? '', /^noindex, nofollow/);
  const csp = sent.get('Content-Security-Policy') ?? '';
  assert.match(csp, /form-action 'none'/);
  assert.ok(csp.endsWith(`; ${PREVIEW_SANDBOX}`));
  assert.doesNotMatch(csp, /allow-forms|allow-same-origin/);
  // No script runs: the page's policy, kept as it is, allows none.
  assert.match(csp, /^default-src 'none'/);
  assert.doesNotMatch(csp, /script-src/);
  assert.match(csp, /frame-ancestors 'none'/);
});
