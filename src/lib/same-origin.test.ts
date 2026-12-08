import assert from 'node:assert/strict';
import test from 'node:test';
import { refuseCrossSiteFormPost } from './same-origin.ts';

const post = (headers: Record<string, string>) =>
  refuseCrossSiteFormPost(
    new Request('https://app.example/api/showcase/claim', {
      method: 'POST',
      headers,
    })
  );

test('a form post from this app passes, one from elsewhere is refused', () => {
  assert.equal(post({ 'sec-fetch-site': 'same-origin', origin: 'null' }), null);
  assert.equal(post({ origin: 'https://app.example' }), null);
  assert.equal(post({ 'sec-fetch-site': 'cross-site' })?.status, 403);
  assert.equal(post({ 'sec-fetch-site': 'same-site' })?.status, 403);
  assert.equal(post({ origin: 'https://evil.example' })?.status, 403);
  assert.equal(post({})?.status, 403);
});
