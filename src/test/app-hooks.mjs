/*
 * Module hooks that let `node --test` draw the app's own components, which
 * are written as JSX with imports a bundler reads: '@/…' for src/, no file
 * endings, and Next's own modules. Their files are compiled as ui-hooks.mjs
 * compiles @levuche/ui's. Registered by load-app.ts, after load-ui.ts.
 */
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ts = createRequire(import.meta.url)('typescript');
const src = new URL('../', import.meta.url).href;

const ENDINGS = ['', '.ts', '.tsx', '/index.ts', '/index.tsx'];

export async function resolve(specifier, context, next) {
  const own = context.parentURL?.startsWith(src);
  const at = !own
    ? null
    : specifier.startsWith('@/')
      ? new URL(specifier.slice(2), src).href
      : specifier.startsWith('.')
        ? new URL(specifier, context.parentURL).href
        : null;
  if (at) {
    for (const ending of ENDINGS)
      if (/\.\w+$/.test(at + ending) && existsSync(fileURLToPath(at + ending)))
        return next(at + ending, context);
  }
  // Next's modules have no `exports` map: node wants their file's name.
  if (own && /^next\/[\w/-]+$/.test(specifier))
    return next(`${specifier}.js`, context);
  return next(specifier, context);
}

export async function load(url, context, next) {
  if (!url.startsWith(src) || !url.endsWith('.tsx')) return next(url, context);
  const { outputText } = ts.transpileModule(
    await readFile(fileURLToPath(url), 'utf8'),
    {
      fileName: fileURLToPath(url),
      compilerOptions: {
        module: ts.ModuleKind.ESNext,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX,
      },
    }
  );
  return { format: 'module', source: outputText, shortCircuit: true };
}
