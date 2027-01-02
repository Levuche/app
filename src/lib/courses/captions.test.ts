// Captions as people upload them, and what is kept of them. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  autoCaptions,
  automaticLanguage,
  CAPTION_LANGUAGES,
  captionTag,
} from './caption-languages.ts';
import {
  cleanTranscript,
  type Cue,
  cuesToVtt,
  readCues,
  transcriptOf,
} from './captions.ts';
import { MAX_TEXT_BYTES } from './media-limits.ts';

test('VTT and SRT come out as the same plain captions', () => {
  const vtt = `\ufeffWEBVTT - made up\r\n\r\nNOTE nobody sees this --\r\nnot this\r\n\r\nSTYLE\r\n::cue { background: url(https://example.com/x) }\r\n\r\nintro\r\n00:01.000 --> 00:02.500 align:start position:0%\r\n<v.loud Anna>Hello <b>you</b> &amp; me</v>\r\nsecond line\r\n\r\n01:00:00.000 --> 01:00:01.000\r\nLate`;
  const cues: Cue[] = [
    { start: 1, end: 2.5, text: 'Anna: Hello you & me\nsecond line' },
    { start: 3600, end: 3601, text: 'Late' },
  ];
  assert.deepEqual(readCues(vtt), cues);
  const srt =
    '1\n00:00:01,000 --> 00:00:02,500\n{\\an8}Anna: Hello <i>you</i> & me\nsecond line\n2\n01:00:00,000 --> 01:00:01,000\nLate\n';
  assert.deepEqual(readCues(srt), cues);
  // Ours comes back as it went.
  assert.deepEqual(readCues(cuesToVtt(cues)), cues);
  assert.equal(
    cuesToVtt([cues[0]]),
    'WEBVTT\n\n00:00:01.000 --> 00:00:02.500\nAnna: Hello you &amp; me\nsecond line\n'
  );
});

test('nothing in a caption can end it, start another or carry a tag', () => {
  const out = cuesToVtt([
    { start: 0, end: 1, text: 'a\n\n00:09.000 --> 00:10.000\n<img src=x>' },
  ]);
  assert.deepEqual(readCues(out)?.length, 1);
  assert.ok(!out.includes('<img'));
  assert.equal(
    readCues('00:00.000 --> 00:01.000\n<img src=x onerror=1>hi')?.[0].text,
    'hi'
  );
});

test('what can’t be read is refused, and a huge line ends soon', () => {
  for (const bad of [
    '',
    'WEBVTT',
    'just words',
    '00:02.000 --> 00:01.000\nbackwards',
    '00:00.000 --> 00:01.000\nCaf\ufffd',
    `00:00.000 --> 00:01.000\n${'x'.repeat(MAX_TEXT_BYTES)}`,
  ])
    assert.equal(readCues(bad), null, bad.slice(0, 40));
  const from = Date.now();
  readCues(`00:00.000 --> 00:01.000\n${'<'.repeat(MAX_TEXT_BYTES - 100)}`);
  readCues(`00:00.000 --> 00:01.000\n${'<v a'.repeat(100_000)}`);
  assert.ok(Date.now() - from < 2000);
});

test('a transcript is paragraphs: a pause after a sentence starts one', () => {
  assert.equal(
    transcriptOf([
      { start: 0, end: 1, text: 'One\nand two.' },
      { start: 1.2, end: 2, text: 'Three' },
      { start: 9, end: 10, text: 'goes on.' },
      { start: 13, end: 14, text: 'Next.' },
    ]),
    'One and two. Three goes on.\n\nNext.'
  );
  assert.equal(transcriptOf([]), '');
  assert.equal(cleanTranscript(' a \r\n\r\n\r\n\r\nb\u0000 '), 'a\n\nb');
  assert.equal(cleanTranscript('  '), null);
  assert.equal(cleanTranscript(4), null);
  assert.equal(cleanTranscript('é'.repeat(MAX_TEXT_BYTES)), null);
});

test('languages: which captions come by themselves, and what a tag is', () => {
  assert.equal(automaticLanguage('en-GB'), 'en');
  assert.equal(automaticLanguage('nb'), 'no');
  assert.equal(autoCaptions('hi'), false);
  assert.equal(captionTag('PT-br'), 'pt-BR');
  for (const bad of ['', 'not a tag', '../x', 'en-u-ca-buddhist', null, 5])
    assert.equal(captionTag(bad), null);
  for (const { code } of CAPTION_LANGUAGES)
    assert.equal(captionTag(code), code);
});
