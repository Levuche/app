// What the browser is sent with a screen: heavy code that only the server,
// or only a part most visits never open, needs must not be reached from it
// by a plain import. Run with `npm test`.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const src = fileURLToPath(new URL('../', import.meta.url));
const ENDINGS = ['', '.ts', '.tsx', '/index.ts', '/index.tsx'];

function fileFor(from: string, specifier: string): string | undefined {
  const base = specifier.startsWith('@/')
    ? path.join(src, specifier.slice(2))
    : specifier.startsWith('.')
      ? path.resolve(path.dirname(from), specifier)
      : undefined;
  return base === undefined
    ? undefined
    : ENDINGS.map((ending) => base + ending).find(
        (file) => existsSync(file) && statSync(file).isFile()
      );
}

const read = new Map<string, { text: string; imports: string[] }>();
/** A file and what it imports to run: types and `import()` are left out. */
function look(file: string) {
  const known = read.get(file);
  if (known) return known;
  const text = readFileSync(file, 'utf8');
  const { outputText } = ts.transpileModule(text, {
    fileName: file,
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
    },
  });
  const imports = ts
    .createSourceFile(file, outputText, ts.ScriptTarget.ES2022)
    .statements.flatMap((one) =>
      (ts.isImportDeclaration(one) || ts.isExportDeclaration(one)) &&
      one.moduleSpecifier &&
      ts.isStringLiteral(one.moduleSpecifier)
        ? [one.moduleSpecifier.text]
        : []
    );
  const found = { text, imports };
  read.set(file, found);
  return found;
}

/** The way from `start` to a file or package that ends in `target`, or null. */
function wayTo(start: string, target: string): string[] | null {
  const from = new Map<string, string | null>([[start, null]]);
  const next = [start];
  for (let file = next.pop(); file; file = next.pop()) {
    // A server action's file: the browser gets only its address.
    if (/^['"]use server/.test(look(file).text)) continue;
    for (const specifier of look(file).imports) {
      const to = fileFor(file, specifier) ?? specifier;
      if (from.has(to)) continue;
      from.set(to, file);
      if (to === target || to.endsWith(`/${target}`)) {
        const way: string[] = [];
        for (let at: string | null = to; at; at = from.get(at) ?? null)
          way.unshift(path.isAbsolute(at) ? path.relative(src, at) : at);
        return way;
      }
      if (path.isAbsolute(to)) next.push(to);
    }
  }
  return null;
}

const clientFiles = readdirSync(src, { recursive: true, encoding: 'utf8' })
  .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
  .map((file) => path.join(src, file))
  .filter((file) => /^['"]use client/m.test(readFileSync(file, 'utf8')));
const inApp = (file: string) => path.join(src, 'app/(app)', file);

test('no browser code reaches the kept files’ store and its font reader', () => {
  assert.ok(clientFiles.length > 50);
  for (const file of clientFiles)
    for (const target of ['lib/files.ts', 'lib/font-meta.ts', 'node:zlib'])
      assert.equal(wayTo(file, target)?.join(' → '), undefined);
});

test('the editor, Brand and Settings load the rich text editor on its own', () => {
  for (const file of [
    'sites/[workspaceId]/edit/page-editor.tsx',
    'sites/[workspaceId]/brand/brand-screen.tsx',
  ])
    assert.equal(
      wayTo(inApp(file), 'settings/rich-text.tsx')?.join(' → '),
      undefined
    );
  // The check itself can see it, from the file that does import it.
  assert.ok(
    wayTo(path.join(src, 'components/settings/rich-text.tsx'), '@tiptap/react')
  );
});

test('Home’s ideas and the examples to start from load the drawings later', () => {
  for (const file of [
    'sites/[workspaceId]/idea-cards.tsx',
    '(main)/new/example-picker.tsx',
  ])
    assert.equal(
      wayTo(inApp(file), 'components/page-blocks.tsx')?.join(' → '),
      undefined
    );
});
