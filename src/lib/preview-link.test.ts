// Preview links' plain rules (preview-link.ts). Run with `npm test`.
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import {
  isPreviewCode,
  isPreviewDays,
  newPreviewCode,
  previewAddress,
  previewOrigin,
  timeLeft,
} from './preview-link.ts';

const saved = {
  origin: process.env.NEXT_PUBLIC_SITES_ORIGIN,
  host: process.env.NEXT_PUBLIC_SITES_PATH_HOST,
};
afterEach(() => {
  for (const [key, value] of [
    ['NEXT_PUBLIC_SITES_ORIGIN', saved.origin],
    ['NEXT_PUBLIC_SITES_PATH_HOST', saved.host],
  ] as const)
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
});

test('the address comes from the environment, the same code on each', () => {
  delete process.env.NEXT_PUBLIC_SITES_ORIGIN;
  delete process.env.NEXT_PUBLIC_SITES_PATH_HOST;
  const code = 'a'.repeat(32);
  // Production: levuche.page itself.
  assert.equal(
    previewAddress('maya', code),
    `https://levuche.page/preview/maya/${code}`
  );
  // Dev: the dev Worker's host.
  process.env.NEXT_PUBLIC_SITES_PATH_HOST = 'sites-dev.levuche.com';
  assert.equal(
    previewAddress('maya', code),
    `https://sites-dev.levuche.com/preview/maya/${code}`
  );
  // The browser tests' local Worker, scheme and all.
  process.env.NEXT_PUBLIC_SITES_ORIGIN = 'http://localhost:3102/';
  assert.equal(
    previewAddress('maya', code),
    `http://localhost:3102/preview/maya/${code}`
  );
  // The app's security policy names the same host.
  assert.equal(previewOrigin(), 'http://localhost:3102');
});

test('a code is 32 letters and digits, new each time', () => {
  const one = newPreviewCode();
  assert.ok(isPreviewCode(one));
  assert.notEqual(newPreviewCode(), one);
  assert.equal(isPreviewCode('A'.repeat(32)), false);
  assert.equal(isPreviewCode('a'.repeat(31)), false);
  assert.equal(isPreviewCode('a'.repeat(64)), false);
});

test('a link lasts a day or a week, nothing else', () => {
  assert.ok(isPreviewDays(1));
  assert.ok(isPreviewDays('7'));
  for (const no of [0, 2, 30, '', null, undefined, 'week'])
    assert.equal(isPreviewDays(no), false);
});

test('time left never says more than is left', () => {
  const now = new Date('2027-01-01T00:00:00Z');
  const at = (ms: number) => new Date(now.getTime() + ms).toISOString();
  assert.equal(timeLeft(at(59 * 60e3), now), 'less than an hour');
  assert.equal(timeLeft(at(-1), now), 'less than an hour');
  assert.equal(timeLeft(at(60 * 60e3), now), '1 hour');
  assert.equal(timeLeft(at(24 * 3600e3 - 1), now), '23 hours');
  assert.equal(timeLeft(at(47 * 3600e3), now), '47 hours');
  assert.equal(timeLeft(at(7 * 24 * 3600e3), now), '7 days');
  assert.equal(timeLeft(at(7 * 24 * 3600e3 - 1), now), '6 days');
});
