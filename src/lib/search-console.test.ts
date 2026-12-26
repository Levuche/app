// The code a creator pastes from Google Search Console. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { searchConsoleCode } from './search-console.ts';

const CODE = 'made-up_Code0123456789abcdefghijklmnopqrstuv';

test('the code comes from the whole tag, or by itself', () => {
  for (const pasted of [
    `<meta name="google-site-verification" content="${CODE}" />`,
    `  <meta name="google-site-verification" content="${CODE}">\n`,
    `<META content='${CODE}' name='google-site-verification'/>`,
    `<meta name=“google-site-verification” content=“${CODE}” />`,
    CODE,
    ` ${CODE} `,
  ])
    assert.equal(searchConsoleCode(pasted), CODE, pasted);
});

test('anything else is refused, and nothing pasted gets on the page', () => {
  for (const pasted of [
    '',
    'hello',
    // The DNS record's text, the HTML file and another service's tag.
    `google-site-verification=${CODE}`,
    'google0123456789abcdef.html',
    `<meta name="msvalidate.01" content="${CODE}" />`,
    `<meta name="google-site-verification" content="" />`,
    `<meta name="google-site-verification" content="${CODE}&quot;><script>" />`,
    `<script name="google-site-verification" content="${CODE}"></script>`,
    `${CODE}"><script>alert(1)</script>`,
    CODE.repeat(3),
    `<meta ${'a '.repeat(600)}>`,
    undefined,
    42,
  ])
    assert.equal(searchConsoleCode(pasted), null, String(pasted));
});
