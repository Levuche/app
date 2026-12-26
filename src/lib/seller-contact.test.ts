import assert from 'node:assert/strict';
import test from 'node:test';
import {
  checkSellerContact,
  checkWhoSells,
  MAX_CONTACT_ADDRESS,
  MAX_LEGAL_NAME,
  readSellerContact,
  readSellerDetails,
  withSellerContact,
  withWhoSells,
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

test('who sells is kept before there is an email, and never reaches the buy page', () => {
  const legal = withWhoSells(
    { terms: 'https://a.example/t' },
    { legalName: 'Asha Rao', business: false, address: '1 Road' }
  );
  assert.deepEqual(readSellerDetails(legal), {
    legalName: 'Asha Rao',
    business: false,
    email: '',
    address: '1 Road',
  });
  // No email yet: buyers have nobody to write to, so there's no contact.
  assert.equal(readSellerContact(legal), null);
  // With one, what the buy page and the order page's contact show has no
  // legal name in it.
  const both = withSellerContact(legal, {
    email: 'me@example.com',
    address: '1 Road',
  });
  assert.deepEqual(readSellerContact(both), {
    email: 'me@example.com',
    address: '1 Road',
  });
  assert.equal(readSellerDetails(both).legalName, 'Asha Rao');
  assert.equal(both.terms, 'https://a.example/t');
});

test('nothing saved reads as nothing, and a kind never said stays unsaid', () => {
  const nothing = { legalName: '', business: null, email: '', address: '' };
  assert.deepEqual(readSellerDetails(null), nothing);
  assert.deepEqual(readSellerDetails({ contact: 'x' }), nothing);
  assert.deepEqual(
    readSellerDetails({ contact: { legalName: 7, business: 'yes' } }),
    nothing
  );
});

test('changing who sells keeps the email, and an address left empty goes', () => {
  const links = {
    contact: { email: 'me@example.com', address: '1 Road', legalName: 'Old' },
  };
  assert.deepEqual(withWhoSells(links, { legalName: 'New', business: true }), {
    contact: { email: 'me@example.com', legalName: 'New', business: true },
  });
  // And the other way: the contact alone, saved, keeps who sells.
  assert.deepEqual(
    withSellerContact(
      { contact: { ...links.contact, business: true } },
      { email: 'you@example.com' }
    ),
    { contact: { email: 'you@example.com', legalName: 'Old', business: true } }
  );
});

test('the legal name and the kind are needed, the address only has to fit', () => {
  const checked = (over: object) =>
    checkWhoSells({
      legalName: 'Asha Rao',
      kind: 'person',
      address: '',
      ...over,
    });
  assert.deepEqual(checked({}).who, { legalName: 'Asha Rao', business: false });
  assert.deepEqual(
    checked({
      legalName: '  Asha   Rao Studio ',
      kind: 'business',
      address: '1 Road',
    }).who,
    { legalName: 'Asha Rao Studio', business: true, address: '1 Road' }
  );
  for (const legalName of ['', '  ', 'A', null])
    assert.deepEqual(checked({ legalName }).errors, {
      legalName: 'Add your legal or business name.',
    });
  assert.ok(
    checked({ legalName: 'a'.repeat(MAX_LEGAL_NAME + 1) }).errors?.legalName
  );
  assert.ok(checked({ kind: 'company' }).errors?.kind);
  assert.ok(checked({ address: 'me@example.com' }).errors?.address);
});
