// Names the Stats tab and the Home summary show for channels and countries
// (#689). Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { channelName, countryName } from './stats-words.ts';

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
