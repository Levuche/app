// The editor's named events (#166). Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { outcomeEvent, PAGE_STARTED, sizeBucket } from './editor-events.ts';

test('a publish outcome is a published event, first only for version 1', () => {
  assert.deepEqual(outcomeEvent('published-1'), {
    name: 'published',
    props: { first: true },
  });
  assert.deepEqual(outcomeEvent('published-left-out-1'), {
    name: 'published',
    props: { first: true },
  });
  assert.deepEqual(outcomeEvent('published-12'), {
    name: 'published',
    props: { first: false },
  });
});

test('rollback and the preview link are steps; other outcomes are not', () => {
  assert.deepEqual(outcomeEvent('live-3'), { name: 'rolled_back' });
  assert.deepEqual(outcomeEvent('preview-on'), {
    name: 'preview_link_shared',
  });
  for (const done of [
    undefined,
    '',
    'preview-off',
    'not-published',
    'not-changed',
    'needs-buying',
    'paid',
    'published-x',
  ])
    assert.equal(outcomeEvent(done), null);
});

test('a picture size goes as a bucket, never its bytes', () => {
  assert.equal(sizeBucket(50 * 1024), 'under_100kb');
  assert.equal(sizeBucket(300 * 1024), '100_500kb');
  assert.equal(sizeBucket(1024 * 1024), '500kb_2mb');
  assert.equal(sizeBucket(5 * 1024 * 1024), 'over_2mb');
  assert.equal(sizeBucket(Number.NaN), 'unknown');
});

test('a page that was just made is our own step and a lead for the ad tags', () => {
  assert.deepEqual(PAGE_STARTED, [
    { name: 'site_created' },
    { name: 'lead', props: { source: 'page_started' } },
  ]);
});
