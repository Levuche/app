// A folder of files, or a pasted list, as lessons in order. Every name here
// is made up. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  cleanName,
  kindOfFile,
  type Line,
  linesOfFiles,
  linesOfText,
  textOfFile,
  treeOf,
} from './import.ts';

const drawn = (lines: readonly Line<string>[]) =>
  lines.map(
    (line) =>
      `${'  '.repeat(line.level - 1)}${line.section ? '#' : '-'} ${line.title}`
  );
const files = (...paths: string[]) =>
  linesOfFiles(paths.map((path) => ({ path, file: path })));

test('names lose their ending, their number and their low lines', () => {
  for (const [name, title] of [
    ['01 - Intro.mp4', 'Intro'],
    ['01_the_first_loaf.mov', 'The first loaf'],
    ['3. Shaping.pdf', 'Shaping'],
    ['1.2 Rye and wheat.mp4', 'Rye and wheat'],
    ['how-to-knead-dough.mp4', 'How to knead dough'],
    ['e-mail list.mp4', 'E-mail list'],
    ['iPhone tips.mp4', 'iPhone tips'],
    ['12.mp4', '12'],
    ['100 ways to fold.mp4', '100 ways to fold'],
    ['Dr. Rye.mp4', 'Dr. Rye'],
    ['रोटी_बनाना.mp4', 'रोटी बनाना'],
    [`${'long '.repeat(60)}.mp4`, `${'long '.repeat(30)}`.trim()],
  ])
    assert.equal(
      cleanName(name).toLowerCase(),
      title.toLowerCase(),
      `${name} is ${title}`
    );
  assert.equal(cleanName('Week 1.5', true), 'Week 1.5');
});

test('a folder becomes sections and lessons in the order of their names', () => {
  const { lines, left } = files(
    'Bread/2 Shaping/10 Bake.mp4',
    'Bread/2 Shaping/2 Fold.mp4',
    'Bread/1 Start/01 Intro.mp4',
    'Bread/1 Start/01 Intro.pdf',
    'Bread/1 Start/01 Intro.en.vtt',
    'Bread/1 Start/02 Tools.mp3',
    'Bread/1 Start/lost.srt',
    'Bread/1 Start/.DS_Store',
    'Bread/__MACOSX/1 Start/._01 Intro.mp4',
    'Bread/empty/Thumbs.db'
  );
  assert.deepEqual(drawn(lines), [
    '# Start',
    '  - Intro',
    '  - Tools',
    '# Shaping',
    '  - Fold',
    '  - Bake',
  ]);
  assert.deepEqual(
    lines[1].files.map((one) => one.kind),
    ['video', 'pdf']
  );
  assert.deepEqual(lines[1].captions, [
    { file: 'Bread/1 Start/01 Intro.en.vtt', language: 'en' },
  ]);
  assert.deepEqual(left, ['lost.srt']);
});

test('loose files are lessons, and folders too deep go flat', () => {
  assert.deepEqual(drawn(files('b.mp4', 'a.pdf').lines), ['- A', '- B']);
  assert.deepEqual(drawn(files('x.mp4', 'one/two/three/four/deep.mp4').lines), [
    '# One',
    '  # Two',
    '    - Deep',
    '- X',
  ]);
  assert.deepEqual(files().lines, []);
});

test('a file’s kind comes from its ending, else from its type', () => {
  assert.equal(kindOfFile('a.MOV'), 'video');
  assert.equal(kindOfFile('a.m4a'), 'audio');
  assert.equal(kindOfFile('a.heic'), 'picture');
  assert.equal(kindOfFile('a.docx'), 'file');
  assert.equal(kindOfFile('clip', 'video/mp4'), 'video');
  assert.equal(kindOfFile('scan', 'application/pdf'), 'pdf');
});

test('a pasted list: further in is inside', () => {
  assert.deepEqual(
    drawn(
      linesOfText(
        'Getting started\n\t1.1 Welcome (2:30)\n\t1.2 Tools\nBaking\n  - The oven\n  - Steam 12:05'
      )
    ),
    [
      '# Getting started',
      '  - Welcome',
      '  - Tools',
      '# Baking',
      '  - The oven',
      '  - Steam',
    ]
  );
});

test('a pasted list: headings, "Week 2" and a colon make sections', () => {
  assert.deepEqual(
    drawn(linesOfText('Week 1\nFlour\nWater\nWeek 2: Heat\nLesson 3: Ovens')),
    ['# Week 1', '  - Flour', '  - Water', '# Week 2: Heat', '  - Ovens']
  );
  assert.deepEqual(
    drawn(linesOfText('# Start\n## Tools\n* Bowl\n* Scale\n# End\nBye')),
    ['# Start', '  # Tools', '    - Bowl', '    - Scale', '# End', '  - Bye']
  );
  assert.deepEqual(drawn(linesOfText('Basics:\nFlour\nWater')), [
    '# Basics',
    '  - Flour',
    '  - Water',
  ]);
  // Nothing says a section: all are lessons.
  assert.deepEqual(drawn(linesOfText('Flour\r\nWater\n\n• Salt')), [
    '- Flour',
    '- Water',
    '- Salt',
  ]);
  assert.deepEqual(linesOfText(' \n '), []);
});

test('two columns of a spreadsheet are section and lesson', () => {
  const wanted = [
    '# Start',
    '  - Flour, water',
    '  - Salt',
    '# Heat',
    '  - Oven',
  ];
  assert.deepEqual(
    drawn(
      linesOfText('Section\tLesson\nStart\tFlour, water\n \tSalt\nHeat\tOven')
    ),
    wanted
  );
  assert.deepEqual(
    drawn(
      linesOfText(
        textOfFile(
          'list.csv',
          '\ufeffSection,Lesson\r\nStart,"Flour, water"\r\nStart,Salt\r\nHeat,Oven\r\n'
        )
      )
    ),
    wanted
  );
  assert.equal(textOfFile('list.txt', 'a, b'), 'a, b');
});

test('no list goes deeper than the outline', () => {
  const lines = linesOfText('a\n b\n  c\n   d\n    e');
  assert.deepEqual(drawn(lines), [
    '# a',
    '  # b',
    '    - c',
    '    - d',
    '    - e',
  ]);
});

test('lines become a tree, whatever the creator changed', () => {
  const lines = linesOfText('Week 1\nFlour\nWater\nWeek 2\nHeat');
  // "Week 1" is a lesson after all: what stood in it stands beside it.
  lines[0].section = false;
  lines[2].title = '  ';
  assert.deepEqual(
    treeOf(lines).map((one) => [
      one.kind,
      one.title,
      one.inside.map((in_) => in_.title),
    ]),
    [
      ['lesson', 'Week 1', []],
      ['lesson', 'Flour', []],
      ['section', 'Week 2', ['Heat']],
    ]
  );
});
