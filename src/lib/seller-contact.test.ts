import assert from 'node:assert/strict';
import test from 'node:test';
import {
  checkSellerContact,
  MAX_CONTACT_ADDRESS,
  readSellerContact,
  withSellerContact,
  writeToHref,
} from './seller-contact.ts';

test('the contact is read from the page’s policy links, cleaned', () => {
  assert.equal(readSellerContact(null), null);
  assert.equal(readSellerContact({ terms: 'https://a.example/t' }), null);
  assert.equal(readSellerContact({ contact: { email: 'nope' } }), null);
  assert.deepEqual(
    readSellerContact({
      contact: { email: ' me@example.com ', address: ' 1 Road \n\n  Town ' },
    }),
    { email: 'me@example.com', address: '1 Road\nTown' }
  );
  // An address too long to show is left out; the email still shows.
  assert.deepEqual(
    readSellerContact({
      contact: { email: 'me@example.com', address: 'a'.repeat(400) },
    }),
    { email: 'me@example.com' }
  );
});

test('an email that would change the mailto: link is refused', () => {
  for (const email of [
    'me@example.com?cc=x@y.z',
    'me@example.com#x',
    'a&b@example.com',
    'me@exa mple.com',
    '<me@example.com>',
    'javascript:alert(1)@x.y',
  ])
    assert.equal(readSellerContact({ contact: { email } }), null, email);
});

test('the typed contact needs an email, and an address that fits', () => {
  assert.deepEqual(checkSellerContact({ email: '', address: '' }).errors, {
    email: 'Add the email buyers can write to.',
  });
  assert.ok(checkSellerContact({ email: 'me@', address: '' }).errors?.email);
  assert.ok(
    checkSellerContact({
      email: 'me@example.com',
      address: 'a'.repeat(MAX_CONTACT_ADDRESS + 1),
    }).errors?.address
  );
  assert.ok(
    checkSellerContact({
      email: 'me@example.com',
      address: '1\n2\n3\n4\n5\n6\n7',
    }).errors?.address
  );
  assert.deepEqual(
    checkSellerContact({ email: 'me@example.com', address: '  ' }).contact,
    { email: 'me@example.com' }
  );
});

test('saving the contact keeps every other link as saved', () => {
  const links = {
    terms: 'https://a.example/t',
    footer: { copyright: 'Me' },
    contact: { email: 'old@example.com' },
  };
  assert.deepEqual(withSellerContact(links, { email: 'new@example.com' }), {
    terms: 'https://a.example/t',
    footer: { copyright: 'Me' },
    contact: { email: 'new@example.com' },
  });
});

test('Write to opens the buyer’s email, with the order as the subject', () => {
  assert.equal(writeToHref('me@example.com'), 'mailto:me@example.com');
  assert.equal(
    writeToHref('me@example.com', 'Order AB12CD34'),
    'mailto:me@example.com?subject=Order%20AB12CD34'
  );
  assert.equal(writeToHref('nope'), null);
});

test('an email in the address field is refused, and never shown (#1038)', () => {
  assert.deepEqual(
    readSellerContact({
      contact: { email: 'me@example.com', address: 'me@example.com' },
    }),
    { email: 'me@example.com' }
  );
  const typed = checkSellerContact({
    email: 'me@example.com',
    address: ' other@example.com ',
  });
  assert.ok(typed.errors?.address);
  assert.deepEqual(
    checkSellerContact({ email: 'me@example.com', address: '1 Road\nTown' }),
    { contact: { email: 'me@example.com', address: '1 Road\nTown' } }
  );
});
