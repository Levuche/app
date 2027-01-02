// A file is what its bytes say. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { answerOf } from './file-links.ts';
import { typeOf } from './file-types.ts';

const text = (value: string) =>
  Uint8Array.from(value, (one) => one.charCodeAt(0));

test('sound, PDFs and pictures by their first bytes, whatever the name', () => {
  const cases: [Parameters<typeof typeOf>[0], Uint8Array, string | null][] = [
    ['audio', text('ID3\x03\x00'), 'audio/mpeg'],
    ['audio', text('\xff\xfb\x90\x00'), 'audio/mpeg'],
    ['audio', text('\xff\xf1\x50\x80'), 'audio/aac'],
    ['audio', text('RIFF\x00\x00\x00\x00WAVEfmt '), 'audio/wav'],
    [
      'audio',
      text('\x00\x00\x00\x18ftypM4A \x00\x00\x00\x00mp42'),
      'audio/mp4',
    ],
    ['audio', text('\x00\x00\x00\x18ftypisom\x00\x00\x00\x00mp42'), null],
    ['audio', text('\xff\xd8\xff\xe0'), null],
    ['audio', text(''), null],
    ['pdf', text('junk\n%PDF-1.7'), 'application/pdf'],
    ['pdf', text('<html>'), null],
    ['picture', text('\x89PNG\r\n\x1a\n'), 'image/png'],
    ['picture', text('GIF89a'), null],
    ['picture', text('<svg onload=x>'), null],
  ];
  for (const [kind, head, type] of cases)
    assert.equal(typeOf(kind, head, 'whatever.exe'), type);
});

test('a program may be given as a program, never as something else', () => {
  for (const head of [
    'MZ\x90\x00',
    '\x7fELF',
    '#!/bin/sh',
    '\xcf\xfa\xed\xfe',
  ]) {
    assert.equal(typeOf('file', text(head), 'invoice.pdf'), null);
    assert.equal(typeOf('file', text(head), 'photo.jpg'), null);
    assert.equal(
      typeOf('file', text(head), 'Setup.EXE'),
      'application/octet-stream'
    );
  }
  assert.equal(
    typeOf('file', text('PK\x03\x04'), 'a.zip'),
    'application/octet-stream'
  );
});

test('a file is saved, and only what a page shows is shown', () => {
  const of = (kind: 'file' | 'pdf' | 'picture', mime: string, save = false) =>
    answerOf({ kind, mime, fileName: 'Über "x"\r\nSet-Cookie: a.pdf' }, save);
  const shown = of('pdf', 'application/pdf');
  assert.equal(shown.type, 'application/pdf');
  assert.match(
    shown.disposition,
    /^inline; filename="[\w. -]+"; filename\*=UTF-8''[\w.%-]+$/
  );
  assert.match(of('pdf', 'application/pdf', true).disposition, /^attachment;/);
  assert.match(of('file', 'application/pdf').disposition, /^attachment;/);
  const odd = of('picture', 'text/html');
  assert.equal(odd.type, 'application/octet-stream');
  assert.match(odd.disposition, /^attachment;/);
});
