// A dropped folder is read whole, however the browser hands it over. Run with
// `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { filesDropped, filesOfInput } from './dropped.ts';

const file = (name: string) =>
  new File(['made up'], name, { type: 'text/plain' });
const fileEntry = (name: string, broken = false) => ({
  isFile: true,
  isDirectory: false,
  name,
  file: (done: (one: File) => void, fail: () => void) =>
    broken ? fail() : done(file(name)),
});
const folder = (name: string, ...inside: object[]) => ({
  isFile: false,
  isDirectory: true,
  name,
  createReader() {
    // Two at a time, then an empty answer, as browsers do.
    let at = 0;
    return {
      readEntries: (done: (some: object[]) => void) =>
        done(inside.slice(at, (at += 2))),
    };
  },
});
const drop = (entries: object[], files: File[] = []) =>
  ({
    items: entries.map((entry) => ({ webkitGetAsEntry: () => entry })),
    files,
  }) as unknown as DataTransfer;

test('folders are read to the end, with every path', async () => {
  const found = await filesDropped(
    drop([
      folder(
        'Course',
        fileEntry('1.mp4'),
        folder('Week 1', fileEntry('2.mp4')),
        fileEntry('3.pdf'),
        fileEntry('gone.mp4', true)
      ),
      fileEntry('loose.mp4'),
    ])
  );
  assert.deepEqual(
    found.map((one) => one.path),
    ['Course/1.mp4', 'Course/Week 1/2.mp4', 'Course/3.pdf', 'loose.mp4']
  );
  assert.equal(found[0].type, 'text/plain');
});

test('a browser with no folders gives its files, and so does the picker', async () => {
  const plain = await filesDropped(drop([], [file('a.mp4')]));
  assert.deepEqual(
    plain.map((one) => one.path),
    ['a.mp4']
  );
  const chosen = file('b.mp4');
  Object.defineProperty(chosen, 'webkitRelativePath', {
    value: 'Course/b.mp4',
  });
  assert.equal(filesOfInput([chosen])[0].path, 'Course/b.mp4');
});
