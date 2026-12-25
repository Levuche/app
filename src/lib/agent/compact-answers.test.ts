import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compactAnswers } from './compact-answers.ts';

const answering = (answer: unknown) =>
  compactAnswers({
    name: 'answers',
    description: 'Answers.',
    execute: async () => answer,
  } as never) as unknown as { execute: () => Promise<unknown> };

test('an answer goes out as data and as text on one line (#1498)', async () => {
  const answer = { sections: [{ type: 'link-list', settings: { a: 1 } }] };
  assert.deepEqual(await answering(answer).execute(), {
    content: [{ type: 'text', text: JSON.stringify(answer) }],
    structuredContent: answer,
  });
});

test('words, lists, a request to confirm and a wire answer stay as they are', async () => {
  for (const answer of [
    'Done.',
    null,
    [1, 2],
    { resultType: 'input_required', inputRequests: {} },
    { content: [{ type: 'text', text: 'Hi' }], isError: true },
  ])
    assert.deepEqual(await answering(answer).execute(), answer);
});

test('a refusal is still thrown', async () => {
  const refusing = compactAnswers({
    name: 'refuses',
    description: 'Refuses.',
    execute: async () => {
      throw new Error('No.');
    },
  } as never) as unknown as { execute: () => Promise<unknown> };
  await assert.rejects(refusing.execute(), /No\./);
});
