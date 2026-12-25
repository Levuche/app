// The sign-in email a buyer or a fan gets. Made-up names and links only.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buyerAccessEmail } from './buyer-access-email.ts';

const LINK = 'https://ada.levuche.page/access/0a1b2c';

test('the link is in the text as written, and a real link in the HTML', () => {
  const email = buyerAccessEmail({
    to: 'buyer@example.com',
    creator: 'Ada',
    link: LINK,
  });
  assert.equal(email.to, 'buyer@example.com');
  assert.equal(email.subject, 'Your link to Ada');
  assert.ok(email.text.includes(`\n${LINK}\n`));
  assert.ok(email.html?.includes(`<a href="${LINK}"`));
  assert.ok(email.html?.includes('>Sign in</a>'));
  // The long address isn't shown as words too.
  assert.equal(email.html?.split(LINK).length, 2);
  assert.ok(email.html?.includes('It works once, for 15 minutes.'));
});

test('it goes as sign-in mail', () => {
  const email = buyerAccessEmail({ to: 'a@b.co', creator: 'Ada', link: LINK });
  assert.equal(email.signIn, true);
});

test('a page name is only ever words: no markup, no merge tag', () => {
  const email = buyerAccessEmail({
    to: 'a@b.co',
    creator: '<b>Ada</b> {{email}}',
    link: LINK,
  });
  assert.ok(!email.html?.includes('<b>'));
  assert.ok(email.html?.includes('&lt;b&gt;Ada&lt;/b&gt;'));
  for (const part of [email.subject, email.text, email.html])
    assert.ok(!part?.includes('{{'));
});
