// An email address or phone number typed into a link field (#286). Run
// with `npm test`.
import '../test/load-ui.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  contactAdvice,
  contactLink,
  fullLink,
  linkLogin,
} from './full-link.ts';

const { blockProblems, readyProps } = await import('./blocks.ts');

test('an email address becomes a mailto: link, a phone number a tel: link', () => {
  assert.equal(contactLink(' riya@mailhost.com '), 'mailto:riya@mailhost.com');
  assert.equal(contactLink('+91 98765 43210'), 'tel:+919876543210');
  assert.equal(contactLink('(555) 123-4567'), 'tel:5551234567');
  assert.equal(contactLink('020 7946 0958'), 'tel:02079460958');
});

test('anything else comes back as it was', () => {
  for (const value of [
    'https://example.com',
    'mailto:riya@mailhost.com',
    'tel:+911234567890',
    'example.com/cakes',
    '/about',
    '#contact',
    '2024',
    '12-34',
    'riya@mailhost',
    'call me',
    '',
  ])
    assert.equal(contactLink(value), value);
  // A web address still gets https://, never mailto:.
  assert.equal(fullLink(contactLink('shop.in/@riya')), 'https://shop.in/@riya');
});

test('a web link with a login before the host is found', () => {
  assert.equal(linkLogin('https://riya@mailhost.com'), 'riya@mailhost.com');
  assert.equal(linkLogin('HTTP://riya@mailhost.com/x'), 'riya@mailhost.com');
  for (const value of [
    'https://mailhost.com',
    'https://medium.com/@riya',
    'mailto:riya@mailhost.com',
    'riya@mailhost.com',
    'https://',
  ])
    assert.equal(linkLogin(value), '');
});

test('the advice never says to start an email with https://', () => {
  assert.equal(
    contactAdvice('riya@mailhost.com'),
    'That looks like an email address. Use mailto:riya@mailhost.com.'
  );
  assert.equal(
    contactAdvice('+91 98765 43210'),
    'That looks like a phone number. Use tel:+919876543210.'
  );
  assert.equal(
    contactAdvice('https://riya@mailhost.com'),
    'That opens mailhost.com, not the email address riya@mailhost.com. Use mailto:riya@mailhost.com.'
  );
  assert.equal(
    contactAdvice('riya@mailhost'),
    'That looks like an email address. Put mailto: in front of it.'
  );
  assert.equal(contactAdvice('cakes'), null);
  assert.equal(contactAdvice('https://example.com'), null);
});

const button = (href: string) => ({ links: [{ label: 'Write to me', href }] });

test('publish says what to use for an email or a phone number', () => {
  assert.ok(
    blockProblems('link-list', button('riya@mailhost.com')).includes(
      '“riya@mailhost.com” looks like an email address. Use mailto:riya@mailhost.com.'
    )
  );
  assert.ok(
    blockProblems('link-list', button('https://riya@mailhost.com')).includes(
      '“https://riya@mailhost.com” opens mailhost.com, not the email address riya@mailhost.com. Use mailto:riya@mailhost.com.'
    )
  );
  assert.ok(
    blockProblems('link-list', button('cakes')).includes(
      '“cakes” isn’t a full link. Start it with https://.'
    )
  );
});

test('a link with a login never reaches the live page', () => {
  assert.deepEqual(
    readyProps('link-list', button('https://riya@mailhost.com')).props.links,
    undefined
  );
  assert.deepEqual(
    readyProps('link-list', button('mailto:riya@mailhost.com')).props.links,
    [{ label: 'Write to me', href: 'mailto:riya@mailhost.com' }]
  );
});
