// A creator page draws at once (#3): its fonts are the device's own, its
// styles are inline, and the browser connects early to where its pictures
// are. A font the creator uploads (C11) is declared on the page itself with
// font-display swap and preloaded, so it never holds up the first paint
// either. Run with `npm test`.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { pictureOrigins } from './visitor.ts';

const APP = 'https://app.levuche.com';
const OWN = 'https://sam.levuche.page';

test('the origins of a page’s pictures, as React writes them, without its own', () => {
  const html = [
    `<div data-site style="--page-picture:url(&quot;${APP}/backgrounds/dusk.webp&quot;)">`,
    `<img src="${OWN}/favicon.svg"/>`,
    `<img src="${APP}/files/a.webp" srcSet="https://cdn.example.com/a.webp 2x"/>`,
    `<a href="https://youtube.com/@sam">Videos</a>`,
    `<a href="${APP}/report?site=sam">Report</a>`,
    '</div>',
  ].join('');
  assert.deepEqual(pictureOrigins(html, OWN), [APP, 'https://cdn.example.com']);
  assert.deepEqual(pictureOrigins(html, OWN, 1), [APP]);
});

test('plain links, other schemes and the page’s own pictures connect nowhere', () => {
  for (const html of [
    `<a href="${APP}/report">Report</a>`,
    `<img src="${OWN}/files/me.webp"/>`,
    `<img src="data:image/png;base64,AAAA"/>`,
    `<div style="--page-picture:url(&quot;/backgrounds/dusk.webp&quot;)"></div>`,
    `<img src="http://insecure.example/a.png"/>`,
    // Words on the page have their quotes escaped, so they aren't a src.
    '<p>see src=&quot;https://words.example in a sentence</p>',
  ])
    assert.deepEqual(pictureOrigins(html, OWN), [], html);
});

test('no font files or imported styles hold up the first paint', () => {
  const sheets = [
    new URL('./site.css', import.meta.url),
    new URL('../../node_modules/@levuche/ui/src/tokens.css', import.meta.url),
  ];
  for (const sheet of sheets) {
    const css = readFileSync(sheet, 'utf8');
    assert.doesNotMatch(css, /@font-face/i, sheet.pathname);
    assert.doesNotMatch(css, /@import\s+url\(/i, sheet.pathname);
    assert.doesNotMatch(css, /\.(woff2?|ttf|otf)\b/i, sheet.pathname);
  }
});
