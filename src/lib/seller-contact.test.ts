import assert from 'node:assert/strict';
import test from 'node:test';
import { SELLER_DETAILS_LIMITS } from '@buildbase/sdk';
import {
  checkSellerContact,
  LEGAL_NAME_MAX,
  LEGAL_NAME_MIN,
  MAX_CONTACT_ADDRESS,
  readSellerContact,
  sellerDetailsOf,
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

// Who sells (#1554): the legal name, person or business, and the address,
// kept with the contact and passed to Buildbase.
test('the limits are the ones Buildbase takes', () => {
  assert.equal(LEGAL_NAME_MIN, SELLER_DETAILS_LIMITS.LEGAL_NAME_MIN);
  assert.equal(LEGAL_NAME_MAX, SELLER_DETAILS_LIMITS.LEGAL_NAME_MAX);
  assert.equal(MAX_CONTACT_ADDRESS, SELLER_DETAILS_LIMITS.ADDRESS_MAX);
});

test('who sells is read with the contact, cleaned, and only when it fits', () => {
  assert.deepEqual(
    readSellerContact({
      contact: {
        email: 'me@example.com',
        legalName: '  Made Up   Studio ',
        business: true,
      },
    }),
    { email: 'me@example.com', legalName: 'Made Up Studio', business: true }
  );
  // Too short or too long is left out; a business that isn't true or
  // false is left out; the email still shows.
  assert.deepEqual(
    readSellerContact({
      contact: { email: 'me@example.com', legalName: 'A', business: 'yes' },
    }),
    { email: 'me@example.com' }
  );
  assert.deepEqual(
    readSellerContact({
      contact: {
        email: 'me@example.com',
        legalName: 'a'.repeat(LEGAL_NAME_MAX + 1),
        business: false,
      },
    }),
    { email: 'me@example.com', business: false }
  );
  // Without an email there's no contact at all, name or not.
  assert.equal(
    readSellerContact({ contact: { legalName: 'Made Up Studio' } }),
    null
  );
});

test('the typed legal name is checked by Buildbase’s limits', () => {
  const typed = (legalName: string, needsLegalName = false) =>
    checkSellerContact({
      email: 'me@example.com',
      address: '',
      legalName,
      business: 'person',
      needsLegalName,
    });
  assert.deepEqual(typed('').contact, {
    email: 'me@example.com',
    business: false,
  });
  assert.equal(
    typed('', true).errors?.legalName,
    'Add your legal or business name.'
  );
  assert.equal(
    typed('A').errors?.legalName,
    `Use at least ${LEGAL_NAME_MIN} characters.`
  );
  assert.equal(
    typed('a'.repeat(LEGAL_NAME_MAX + 1)).errors?.legalName,
    `Use up to ${LEGAL_NAME_MAX} characters.`
  );
  assert.deepEqual(typed(' Made  Up ').contact, {
    email: 'me@example.com',
    legalName: 'Made Up',
    business: false,
  });
  // A business is posted as "business"; anything else picks neither.
  assert.equal(
    checkSellerContact({
      email: 'me@example.com',
      address: '',
      business: 'business',
    }).contact?.business,
    true
  );
  assert.equal(
    'business' in
      (checkSellerContact({
        email: 'me@example.com',
        address: '',
        business: 'robot',
      }).contact ?? {}),
    false
  );
});

test('who sells goes to Buildbase only with a legal name', () => {
  assert.equal(sellerDetailsOf(null), null);
  assert.equal(sellerDetailsOf({ email: 'me@example.com' }), null);
  assert.deepEqual(
    sellerDetailsOf({
      email: 'me@example.com',
      legalName: 'Made Up Studio',
      business: true,
      address: '1 Made Up Road\nTown',
    }),
    {
      legalName: 'Made Up Studio',
      business: true,
      address: '1 Made Up Road\nTown',
    }
  );
  // No address and no choice yet: left out, so Buildbase keeps its own.
  assert.deepEqual(
    sellerDetailsOf({ email: 'me@example.com', legalName: 'Made Up' }),
    { legalName: 'Made Up' }
  );
});
