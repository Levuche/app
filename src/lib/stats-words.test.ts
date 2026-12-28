// Names the Stats tab and the Home summary show for channels and countries
// (#689). Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  changeWords,
  channelName,
  countryName,
  daysIn,
  sameClock,
} from './stats-words.ts';

test('a visit with no channel reads as typed or unknown, never blank', () => {
  assert.equal(channelName(''), 'Typed or unknown');
  assert.equal(channelName(' '), 'Typed or unknown');
  assert.equal(channelName('direct'), 'Typed or unknown');
  assert.equal(channelName('instagram'), 'Instagram');
  // A channel with no name of its own keeps its value.
  assert.equal(channelName('mastodon'), 'mastodon');
});

test('countries show by name, not their two-letter code', () => {
  assert.equal(countryName('IN'), 'India');
  assert.equal(countryName('us'), 'United States');
  assert.equal(countryName('GB'), 'United Kingdom');
  assert.equal(countryName('XX'), 'Unknown');
  assert.equal(countryName(''), 'Unknown');
  assert.equal(countryName('T1'), 'Tor network');
  // A code with no known name stays as it is.
  assert.equal(countryName('ZZ'), 'Unknown');
  assert.equal(countryName('AA'), 'AA');
});

test('the change against the range before reads on its own (#708)', () => {
  assert.equal(changeWords(8, 4, 7), 'up 100% from the 7 days before');
  assert.equal(changeWords(9, 10, 30), 'down 10% from the 30 days before');
  assert.equal(changeWords(5, 5, 90), 'same as the 90 days before');
  // Nothing before: no percentage can be worked out, so say there was none.
  assert.equal(changeWords(3, 0, 365), 'none in the 12 months before');
  // Nothing in either range: no line at all.
  assert.equal(changeWords(0, 0, 7), '');
});

test('the screen says which time zone its days are in (#689)', () => {
  assert.equal(
    daysIn('Asia/Kolkata', 7),
    'Days are in your time zone, Asia/Kolkata.'
  );
  assert.equal(
    daysIn('America/New_York', 30),
    'Days are in your time zone, America/New York.'
  );
  assert.equal(daysIn('UTC', 90), 'Days here follow London’s winter time.');
  // 12 months are UTC whoever looks.
  assert.match(
    daysIn('UTC', 365),
    /^Days here follow London’s winter time, because/
  );
});

test('zones with the same clock count as one (#689)', () => {
  const winter = new Date('2026-12-06T10:00:00Z');
  assert.ok(sameClock('Europe/Paris', 'Europe/Berlin', winter));
  assert.ok(sameClock('Europe/London', 'UTC', winter));
  assert.ok(!sameClock('Europe/London', 'UTC', new Date('2026-07-01T10:00Z')));
  assert.ok(!sameClock('Asia/Kolkata', 'UTC', winter));
});
