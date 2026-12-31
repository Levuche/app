// Selling tables are read and written through one door (sellingDb in
// ./db.ts) and never together with the tables of pages (docs/DATABASE.md,
// "Two groups of tables"). This reads every SQL text in the app, the sites
// Worker and the scripts. The learners' tables are in a database of their
// own (LEARNING_DB), asked only through learningDb. Run with `npm test`.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { groupsOf, learningIn, mixOf } from '../../test/selling-groups.ts';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');

/** What the one door's answer is called everywhere it's used. */
const DOOR = 'selling';
/** And the learners' database, answered by learningDb(). */
const LEARNERS = 'learning';

/**
 * Exported functions that take the selling database first, as
 * `serviceOrderStore(selling)` does: found by their first parameter's name.
 */
type Stores = ReadonlySet<string>;

const parse = (code: string) =>
  ts.createSourceFile('code.tsx', code, ts.ScriptTarget.Latest, true);

function visit(node: ts.Node, look: (node: ts.Node) => void) {
  look(node);
  node.forEachChild((child) => visit(child, look));
}

/** The file's functions of that kind: those it exports, or all. */
function storesIn(code: string, all = false): string[] {
  const names: string[] = [];
  visit(parse(code), (node) => {
    if (
      ts.isFunctionDeclaration(node) &&
      node.name &&
      node.parameters[0]?.name.getText() === DOOR &&
      (all || node.modifiers?.some((one) => one.getText() === 'export'))
    )
      names.push(node.name.text);
  });
  return names;
}

/** What's wrong in one file's SQL and its use of the selling tables. */
function problemsIn(code: string, exported: Stores): string[] {
  const source = parse(code);
  const stores = new Set([...exported, ...storesIn(code, true)]);
  const problems: string[] = [];
  const texts = new Map<string, ts.Expression>();
  visit(source, (node) => {
    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.initializer
    )
      texts.set(node.name.text, node.initializer);
  });

  /** An expression's SQL, with the file's own constants put in. */
  const textOf = (node: ts.Node, depth = 0): string => {
    if (depth > 6) return '';
    if (ts.isStringLiteralLike(node)) return node.text;
    if (ts.isIdentifier(node)) {
      const known = texts.get(node.text);
      return known ? textOf(known, depth + 1) : '';
    }
    if (ts.isTemplateExpression(node))
      return (
        node.head.text +
        node.templateSpans
          .map(
            (span) =>
              ` ${textOf(span.expression, depth + 1)} ${span.literal.text}`
          )
          .join('')
      );
    let all = '';
    node.forEachChild((child) => {
      all += ` ${textOf(child, depth + 1)}`;
    });
    return all;
  };
  const through =
    (door: string, asks: string) =>
    (node: ts.Node | undefined): boolean =>
      node !== undefined &&
      ((ts.isIdentifier(node) && node.text === door) ||
        (ts.isCallExpression(node) && node.expression.getText() === asks));
  const throughDoor = through(DOOR, 'sellingDb');
  const toLearners = through(LEARNERS, 'learningDb');
  const say = (node: ts.Node, what: string) =>
    problems.push(
      `line ${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}: ${what}`
    );

  visit(source, (node) => {
    // One text that names both, wherever it's written.
    if (ts.isStringLiteralLike(node) || ts.isTemplateExpression(node)) {
      const sql = textOf(node);
      if (/\b(select|insert|update|delete)\b/i.test(sql)) {
        const mix = mixOf(sql);
        if (mix) say(node, `one statement over both: ${mix}`);
      }
    }
    // `selling` is only ever what the door answered, or was handed on.
    if (
      ts.isVariableDeclaration(node) &&
      node.name.getText() === DOOR &&
      node.initializer?.getText().includes('.DB')
    )
      say(node, '`selling` that isn’t from sellingDb()');
    if (!ts.isCallExpression(node)) return;
    if (
      ts.isIdentifier(node.expression) &&
      stores.has(node.expression.text) &&
      !throughDoor(node.arguments[0])
    )
      say(node, `${node.expression.text} without sellingDb()`);
    if (!ts.isPropertyAccessExpression(node.expression)) return;
    const { name, expression: asked } = node.expression;
    if (name.text === 'prepare' && node.arguments[0]) {
      const sql = textOf(node.arguments[0]);
      const groups = groupsOf(sql);
      const learners = learningIn(sql);
      if (learners.length && !toLearners(asked))
        say(node, `${learners.join(', ')} asked past learningDb()`);
      if (toLearners(asked) && (groups.pages.length || groups.selling.length))
        say(
          node,
          `${[...groups.pages, ...groups.selling].join(', ')} asked of the learners’ database`
        );
      if (groups.selling.length && !throughDoor(asked))
        say(node, `${groups.selling.join(', ')} asked past sellingDb()`);
      if (groups.pages.length && throughDoor(asked))
        say(node, `${groups.pages.join(', ')} asked of the selling database`);
    }
    if (name.text === 'batch') {
      const inBatch: string[] = [];
      visit(node, (one) => {
        if (ts.isStringLiteralLike(one) || ts.isTemplateExpression(one))
          inBatch.push(textOf(one));
      });
      const mix = mixOf(...inBatch);
      if (mix) say(node, `one batch over both: ${mix}`);
    }
  });
  return problems;
}

function filesIn(dir: string): string[] {
  return readdirSync(join(root, dir), { recursive: true, encoding: 'utf8' })
    .filter(
      (file) =>
        /\.(ts|tsx|mjs)$/.test(file) &&
        !/\.test\.tsx?$/.test(file) &&
        !/(^|\/)(node_modules|test)\//.test(file)
    )
    .map((file) => join(root, dir, file));
}

const files = ['src', 'sites/src', 'scripts'].flatMap(filesIn);
const stores = new Set(
  files.flatMap((file) => storesIn(readFileSync(file, 'utf8')))
);

test('no SQL names both groups, and selling tables go through sellingDb()', () => {
  assert.ok(files.length > 100);
  for (const store of ['serviceOrderStore', 'tipMessageStore', 'stopEmails'])
    assert.ok(stores.has(store), store);
  const found = files.flatMap((file) =>
    problemsIn(readFileSync(file, 'utf8'), stores).map(
      (problem) => `${relative(root, file)} ${problem}`
    )
  );
  assert.deepEqual(found, []);
});

test('the check finds what it looks for', () => {
  const finds = (code: string, what: RegExp) => {
    const found = problemsIn(code, stores);
    assert.match(found.join('\n'), what, code);
  };
  finds(
    `selling.prepare(\`SELECT o.order_id FROM order_origins o
       JOIN sites s ON s.id = o.site_id\`)`,
    /one statement over both: order_origins with sites/
  );
  finds(
    `const OWN = 'site_id IN (SELECT id FROM sites WHERE workspace_id = ?1)';
     selling.prepare(\`SELECT id FROM buyer_consents WHERE \${OWN}\`)`,
    /one statement over both: buyer_consents with sites/
  );
  finds(
    `db.batch([db.prepare('DELETE FROM tip_messages'),
       db.prepare('DELETE FROM pages')])`,
    /one batch over both: tip_messages with pages/
  );
  finds(
    `env.DB.prepare('SELECT message FROM tip_messages')`,
    /tip_messages asked past sellingDb/
  );
  finds(`tipMessageStore(env.DB).read(id, [])`, /tipMessageStore without/);
  finds(`const selling = env.DB;`, /isn’t from sellingDb/);
  finds(
    `db.prepare('SELECT id FROM enrolments')`,
    /enrolments asked past learningDb/
  );
  finds(
    `learning.prepare('SELECT id FROM courses')`,
    /courses asked of the learners’ database/
  );
  finds(
    `learning.prepare(\`SELECT e.id FROM enrolments e
       JOIN courses c ON c.id = e.course_id\`)`,
    /one statement over both: enrolments with courses/
  );
  finds(
    `db.batch([learning.prepare('DELETE FROM attempts'),
       db.prepare('DELETE FROM courses')])`,
    /one batch over both: attempts with courses/
  );
  finds(
    `sellingDb(env).prepare('SELECT id FROM sites')`,
    /sites asked of the selling database/
  );
  assert.deepEqual(
    problemsIn(
      `sellingDb(env).prepare('SELECT message FROM tip_messages');
       env.DB.prepare('SELECT id FROM sites');
       tipMessageStore(sellingDb(env));
       learningDb(env).prepare('SELECT id FROM enrolments');`,
      stores
    ),
    []
  );
});
