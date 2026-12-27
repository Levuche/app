// What the app sells as add-ons, and the section packs Buildbase may still
// name (#196): packs aren't sold any more, so nothing takes one to a
// checkout, but an event about one is still known. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  isAddOnFeature,
  isSoldFeature,
  PACK_NAMES,
  packOfFeature,
  PACKS,
} from './packs.ts';

test('only the page, several pages, a domain and no badge are sold', () => {
  for (const sold of ['site', 'pages', 'domain', 'no-badge']) {
    assert.equal(isSoldFeature(sold), true, sold);
    assert.equal(isAddOnFeature(sold), true, sold);
  }
  for (const pack of PACKS)
    assert.equal(isSoldFeature(`pack-${pack}`), false, pack);
  for (const other of ['pack-core', 'pack-', 'levuche', '', 7, null]) {
    assert.equal(isSoldFeature(other), false, String(other));
    assert.equal(isAddOnFeature(other), false, String(other));
  }
});

test('an event about a pack is still known, by its feature', () => {
  for (const pack of PACKS) {
    assert.equal(packOfFeature(`pack-${pack}`), pack);
    assert.equal(isAddOnFeature(`pack-${pack}`), true);
    assert.match(PACK_NAMES[pack], / pack$/);
  }
  for (const other of ['pack-core', 'pack-', 'site'])
    assert.equal(packOfFeature(other), null, other);
});
