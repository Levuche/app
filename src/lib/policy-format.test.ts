// The policy editor's formatting buttons (#10). Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyFormat, FORMAT_LABELS, FORMATS } from './policy-format.ts';

const pick = (value: string, words: string) => {
  const start = value.indexOf(words);
  return [start, start + words.length] as const;
};

test('bold and italic go round the words, and come off again', () => {
  const text = 'We keep your email.';
  const bold = applyFormat('bold', text, ...pick(text, 'your email'));
  assert.equal(bold.value, 'We keep **your email**.');
  assert.equal(bold.value.slice(bold.start, bold.end), 'your email');
  const back = applyFormat('bold', bold.value, bold.start, bold.end);
  assert.equal(back.value, text);
  assert.equal(back.value.slice(back.start, back.end), 'your email');

  const italic = applyFormat('italic', text, ...pick(text, 'keep'));
  assert.equal(italic.value, 'We *keep* your email.');
});

test('with nothing selected, a button adds words to type over', () => {
  const bold = applyFormat('bold', 'Hi ', 3, 3);
  assert.equal(bold.value, 'Hi **bold words**');
  assert.equal(bold.value.slice(bold.start, bold.end), 'bold words');
});

test('headings and lists mark each selected line', () => {
  const text = 'Intro\nWhat we collect\nEmail\nName\nEnd';
  const heading = applyFormat('heading', text, ...pick(text, 'collect'));
  assert.equal(heading.value, 'Intro\n## What we collect\nEmail\nName\nEnd');
  assert.equal(
    applyFormat('heading', heading.value, heading.start, heading.end).value,
    text
  );

  const [start, end] = pick(text, 'Email\nName');
  const bullets = applyFormat('bullets', text, start, end);
  assert.equal(bullets.value, 'Intro\nWhat we collect\n- Email\n- Name\nEnd');
  const numbers = applyFormat(
    'numbers',
    bullets.value,
    bullets.start,
    bullets.end
  );
  assert.equal(numbers.value, 'Intro\nWhat we collect\n1. Email\n2. Name\nEnd');
  assert.equal(
    applyFormat('numbers', numbers.value, numbers.start, numbers.end).value,
    'Intro\nWhat we collect\nEmail\nName\nEnd'
  );
  // The first line, and a selection ending with its line break.
  assert.equal(applyFormat('bullets', 'One\nTwo', 0, 4).value, '- One\nTwo');
});

test('a link selects its address, ready to type', () => {
  const text = 'Read our terms.';
  const link = applyFormat('link', text, ...pick(text, 'terms'));
  assert.equal(link.value, 'Read our [terms](https://).');
  assert.equal(link.value.slice(link.start, link.end), 'https://');
});

test('every button has a label', () => {
  for (const format of FORMATS) assert.ok(FORMAT_LABELS[format]);
});

test('spaces at the ends of the selection stay outside the marks', () => {
  const text = '## Who runs this page';
  const bold = applyFormat('bold', text, 3, 7);
  assert.equal(bold.value, '## **Who** runs this page');
  assert.equal(bold.value.slice(bold.start, bold.end), 'Who');
  const back = applyFormat('bold', bold.value, bold.start, bold.end);
  assert.equal(back.value, text);
});
