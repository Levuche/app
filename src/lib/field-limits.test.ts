// How much each setting holds, and email and phone settings checked with
// ui's checkers (#261): the save action (savedProps, saveProblem), Publish
// (blockProblems) and an AI agent's checks (settingsProblems) refuse what
// the editor's boxes wouldn't take. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';

const {
  blockProblems,
  lengthProblems,
  saveProblem,
  savedProps,
  settingsProblems,
} = await import('./blocks.ts');
const { showsCount, textLimit } = await import('./field-limits.ts');

const LONG_NAME = 'x'.repeat(3000);
// Profile's name holds 80 characters, by its own maxLength in ui (0.13.0).
const NAME_LINE = 'Name is 3,000 characters long. Keep it to 80.';

test('a 3,000-character name is refused by the save action, Publish and an agent', () => {
  const props = { name: LONG_NAME };
  assert.equal(savedProps('creator-header', props), null);
  assert.equal(saveProblem('creator-header', props), NAME_LINE);
  assert.ok(blockProblems('creator-header', props).includes(NAME_LINE));
  assert.ok(settingsProblems('creator-header', props).includes(NAME_LINE));

  const fits = { name: 'x'.repeat(80) };
  assert.deepEqual(savedProps('creator-header', fits), fits);
  assert.deepEqual(lengthProblems('creator-header', fits), []);
  assert.deepEqual(settingsProblems('creator-header', fits), []);
});

test('limits reach list items and groups, and say where', () => {
  const answer = 'a'.repeat(6000);
  const faqs = {
    items: [
      { question: 'Ok?', answer: 'Yes' },
      { question: 'Long?', answer },
    ],
  };
  assert.deepEqual(lengthProblems('faq-list', faqs), [
    'Answer in question 2 is 6,000 characters long. Keep it to 2,000.',
  ]);
  assert.equal(savedProps('faq-list', faqs), null);

  const card = { contact: { name: 'Asha', org: 'o'.repeat(81) } };
  assert.deepEqual(lengthProblems('save-contact', card), [
    'Organisation in contact card is 81 characters long. Keep it to 80.',
  ]);
  assert.match(saveProblem('save-contact', card), /^Organisation/);
  // Too long as a whole, with every setting in its limit.
  const many = {
    items: Array.from({ length: 11 }, (_, i) => ({
      question: `Q${i}`,
      answer: 'a'.repeat(1950),
    })),
  };
  assert.deepEqual(lengthProblems('faq-list', many), []);
  assert.equal(savedProps('faq-list', many), null);
  assert.equal(
    saveProblem('faq-list', many),
    'This section holds too much to save.'
  );
});

test('"not an email" in Save contact is flagged at Publish and for an agent', () => {
  const props = {
    contact: { name: 'Asha', email: 'not an email', phone: 'call me' },
  };
  const problems = blockProblems('save-contact', props);
  assert.ok(
    problems.includes(
      '“not an email” for email in contact card isn’t an email address. Use one such as name@example.com.'
    ),
    problems.join('\n')
  );
  assert.ok(
    problems.some((line) =>
      line.startsWith(
        '“call me” for phone in contact card isn’t a phone number.'
      )
    )
  );
  assert.equal(
    settingsProblems('save-contact', props).filter((line) =>
      line.startsWith('“')
    ).length,
    2
  );

  const good = {
    contact: {
      name: 'Asha',
      email: 'Asha@Example.com',
      phone: '+44 20 7946 0000',
    },
  };
  assert.deepEqual(blockProblems('save-contact', good), []);
  assert.deepEqual(settingsProblems('save-contact', good), []);
  // Left empty, they're simply not on the card.
  assert.deepEqual(
    blockProblems('save-contact', { contact: { name: 'Asha', email: ' ' } }),
    []
  );
});

test('the editor shows the count from nine tenths of a limit', () => {
  assert.equal(textLimit({ type: 'text' }), 300);
  assert.equal(textLimit({ type: 'link' }), 2000);
  assert.equal(textLimit({ type: 'longText' }), 5000);
  assert.equal(textLimit({ type: 'number' }), undefined);
  // A field's own maxLength from ui wins over its kind's.
  assert.equal(textLimit({ type: 'text', maxLength: 40 }), 40);
  assert.equal(showsCount(269, 300), false);
  assert.equal(showsCount(270, 300), true);
  assert.equal(showsCount(4500, 5000), true);
});
