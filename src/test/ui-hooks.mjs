/*
 * Module hooks that let `node --test` load @levuche/ui, which ships its
 * TypeScript and JSX source with imports written without extensions (as a
 * bundler reads them). Node can't strip types inside node_modules or read
 * JSX, so ui's files are compiled here with the TypeScript the app already
 * has, and its extensionless imports are found as .ts, .tsx or index.ts.
 * Only ui's own files are touched. Registered by load-ui.ts.
 */
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ts = createRequire(import.meta.url)('typescript');

const UI_SOURCE = '/node_modules/@levuche/ui/src/';

const isUi = (url) => typeof url === 'string' && url.includes(UI_SOURCE);

export async function resolve(specifier, context, next) {
  if (
    isUi(context.parentURL) &&
    specifier.startsWith('.') &&
    !/\.(m?[jt]sx?|css|json)$/.test(specifier)
  ) {
    for (const ending of ['.ts', '.tsx', '/index.ts']) {
      try {
        return await next(specifier + ending, context);
      } catch {
        // Not this one: try the next ending.
      }
    }
  }
  return next(specifier, context);
}

export async function load(url, context, next) {
  if (!isUi(url) || !/\.tsx?$/.test(url)) return next(url, context);
  const source = await readFile(fileURLToPath(url), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    fileName: fileURLToPath(url),
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
    },
  });
  return { format: 'module', source: outputText, shortCircuit: true };
}
