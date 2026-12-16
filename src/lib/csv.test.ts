import assert from 'node:assert/strict';
import { test } from 'node:test';
import { csvCell, toCsv } from './csv.ts';

test('a cell is kept as text, quoted when it needs to be', () => {
  assert.equal(csvCell('plain'), 'plain');
  assert.equal(csvCell('a, b'), '"a, b"');
  assert.equal(csvCell('say "hi"'), '"say ""hi"""');
  assert.equal(csvCell('two\nlines'), '"two\nlines"');
  // Never a formula.
  assert.equal(csvCell('=SUM(A1)'), "'=SUM(A1)");
  assert.equal(csvCell('+1'), "'+1");
  assert.equal(csvCell('-1'), "'-1");
  assert.equal(csvCell('@me'), "'@me");
});

test('rows become a file with a byte-order mark and Windows line ends', () => {
  assert.equal(
    toCsv([
      ['Name', 'Note'],
      ['Ada', 'a, b'],
    ]),
    '﻿Name,Note\r\nAda,"a, b"\r\n'
  );
});
