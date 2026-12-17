// The editor's Ask an AI agent panel. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  agentPrompt,
  finishStep,
  MAX_WISH,
  NO_PROGRESS,
  readProgress,
  stepCount,
} from './ask-agent.ts';

const page = {
  name: 'Maya’s  cooking\nclasses',
  address: 'maya.levuche.page',
  siteId: '0123456789abcdef01234567',
};

test('the prompt names the page, its address and site_id', () => {
  const prompt = agentPrompt({ ...page, wish: '' });
  assert.match(prompt, /“Maya’s cooking classes”/);
  assert.match(prompt, /maya\.levuche\.page, site_id 0123456789abcdef01234567/);
  assert.match(prompt, /get_page/);
  assert.match(prompt, /ask me what I’d like changed/);
});

test('the prompt carries what they would like, cut to its limit', () => {
  const prompt = agentPrompt({ ...page, wish: '  Add my newest videos ' });
  assert.match(prompt, /Then: Add my newest videos\n/);
  assert.doesNotMatch(prompt, /ask me what/);
  const long = agentPrompt({ ...page, wish: 'a'.repeat(MAX_WISH + 50) });
  assert.ok(long.includes('a'.repeat(MAX_WISH)));
  assert.ok(!long.includes('a'.repeat(MAX_WISH + 1)));
});

test('a page with no name is my page', () => {
  assert.match(agentPrompt({ ...page, name: '  ', wish: '' }), /“my page”/);
});

test('what was kept is read safely', () => {
  assert.deepEqual(readProgress(null), NO_PROGRESS);
  assert.deepEqual(readProgress('not json'), NO_PROGRESS);
  assert.deepEqual(readProgress('7'), NO_PROGRESS);
  assert.deepEqual(
    readProgress(
      JSON.stringify({ at: 'see', done: ['ask', 'nope', 'connect'] })
    ),
    { at: 'see', done: ['connect', 'ask'] }
  );
  assert.deepEqual(readProgress(JSON.stringify({ at: 'elsewhere' })), {
    at: 'connect',
    done: [],
  });
});

test('finishing a step moves on to the next one not done', () => {
  const one = finishStep(NO_PROGRESS, 'connect');
  assert.deepEqual(one, { at: 'ask', done: ['connect'] });
  const skipped = finishStep({ at: 'ask', done: ['connect', 'see'] }, 'ask');
  assert.deepEqual(skipped.at, 'publish');
  const back = finishStep({ at: 'publish', done: ['ask', 'see'] }, 'publish');
  assert.equal(back.at, 'connect');
  const all = finishStep(
    { at: 'publish', done: ['connect', 'ask', 'see'] },
    'publish'
  );
  assert.deepEqual(all, {
    at: 'publish',
    done: ['connect', 'ask', 'see', 'publish'],
  });
});

test('the button counts steps only while they are part way', () => {
  assert.equal(stepCount(NO_PROGRESS), null);
  assert.equal(stepCount({ at: 'see', done: ['connect', 'ask'] }), '3 of 4');
  assert.equal(
    stepCount({ at: 'publish', done: ['connect', 'ask', 'see', 'publish'] }),
    null
  );
});
