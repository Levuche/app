// The Answers tab's reads on a real (local) D1: search, a section, days,
// pages, the sections list, deleting and the CSV (src/lib/forms.ts,
// answers-view.ts). Run with `npm test`.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import '../test/load-ui.ts';

const { siteStore } = await import('./db.ts');
const {
  allFormAnswers,
  answerSections,
  answersCsv,
  deleteFormAnswers,
  findFormAnswers,
  storeFormAnswer,
} = await import('./forms.ts');
const { answerQuery, readAnswerQuery, sectionNames, REMOVED_SECTION } =
  await import('./answers-view.ts');

const dir = mkdtempSync(join(tmpdir(), 'levuche-forms-store-'));
let proxy: Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>>;
let db: D1Database;
let siteId = '';
let otherId = '';
let blockId = '';

const answer = (value: string, label = 'Email') => [
  { label, type: 'email' as const, key: 'email', value },
];

before(async () => {
  execFileSync(
    'npx',
    [
      'wrangler',
      'd1',
      'migrations',
      'apply',
      'DB',
      '--local',
      '--persist-to',
      dir,
    ],
    { env: { ...process.env, CI: '1' }, stdio: 'pipe' }
  );
  proxy = await getPlatformProxy<{ DB: D1Database }>({
    persist: { path: join(dir, 'v3') },
  });
  db = proxy.env.DB;
  const site = await siteStore(db, { workspaceId: 'a'.repeat(24) }).create(
    'asha'
  );
  const other = await siteStore(db, { workspaceId: 'b'.repeat(24) }).create(
    'ben'
  );
  assert.ok(site && other);
  siteId = site.id;
  otherId = other.id;
  const store = siteStore(db, { workspaceId: 'a'.repeat(24) });
  const page = await db
    .prepare('SELECT id FROM pages WHERE site_id = ?1 LIMIT 1')
    .bind(siteId)
    .first<{ id: string }>();
  assert.ok(page);
  // A titled form section, as the editor saves it.
  const block = await store.addBlock(page.id, 'form-section', {
    title: 'Book a call',
  });
  assert.ok(block);
  blockId = block.id;
  const sends: [string, string, string][] = [
    [blockId, 'asha@example.com', '2026-03-01T10:00:00.000Z'],
    [blockId, 'ben@example.com', '2026-03-02T23:30:00.000Z'],
    [blockId, '=HYPERLINK("x")', '2026-03-03T10:00:00.000Z'],
    ['gone-1', '50%_off@example.com', '2026-03-04T10:00:00.000Z'],
  ];
  for (const [block, value, at] of sends) {
    const id = await storeFormAnswer(db, {
      siteId,
      pagePath: block === 'gone-1' ? 'shop' : '',
      blockId: block,
      version: 1,
      answers: answer(value),
    });
    await db
      .prepare('UPDATE form_answers SET created_at = ?2 WHERE id = ?1')
      .bind(id, at)
      .run();
  }
  await storeFormAnswer(db, {
    siteId: otherId,
    pagePath: '',
    blockId,
    version: 1,
    answers: answer('someone-else@example.com'),
  });
});

after(async () => {
  await proxy?.dispose();
  rmSync(dir, { recursive: true, force: true });
});

const emails = (list: { answers: { value: string | string[] }[] }[]) =>
  list.map((one) => one.answers[0].value);

test('answers page newest first, counting every match', async () => {
  const first = await findFormAnswers(db, siteId, {}, { limit: 2 });
  assert.equal(first.total, 4);
  assert.deepEqual(emails(first.answers), [
    '50%_off@example.com',
    '=HYPERLINK("x")',
  ]);
  const second = await findFormAnswers(db, siteId, {}, { limit: 2, offset: 2 });
  assert.deepEqual(emails(second.answers), [
    'ben@example.com',
    'asha@example.com',
  ]);
});

test('a search, a section and days narrow the list, never past the site', async () => {
  const find = async (filter: Parameters<typeof findFormAnswers>[2]) =>
    emails((await findFormAnswers(db, siteId, filter)).answers);
  assert.deepEqual(await find({ search: 'ASHA' }), ['asha@example.com']);
  // % and _ are looked for as themselves, and a quote as typed.
  assert.deepEqual(await find({ search: '50%_' }), ['50%_off@example.com']);
  assert.deepEqual(await find({ search: '%' }), ['50%_off@example.com']);
  assert.deepEqual(await find({ search: 'K("x' }), ['=HYPERLINK("x")']);
  assert.deepEqual(await find({ search: 'someone-else' }), []);
  assert.deepEqual(await find({ search: 'shop' }), ['50%_off@example.com']);
  assert.equal((await find({ blockId })).length, 3);
  assert.deepEqual(await find({ blockId: 'gone-1' }), ['50%_off@example.com']);
  assert.deepEqual(await find({ from: '2026-03-02', to: '2026-03-02' }), [
    'ben@example.com',
  ]);
  // Ben sent at 23:30 UTC, which is already 3 March an hour east of UTC.
  assert.deepEqual(
    await find({ from: '2026-03-03', to: '2026-03-03', tz: -60 }),
    ['=HYPERLINK("x")', 'ben@example.com']
  );
  assert.equal(
    (await allFormAnswers(db, siteId, { from: '2026-03-02' })).length,
    3
  );
});

test('sections are named from the page; a removed one says so', async () => {
  const sections = await answerSections(db, siteId);
  assert.deepEqual(
    sections.map(({ blockId: id, count, type, title }) => ({
      id,
      count,
      type,
      title,
    })),
    [
      { id: blockId, count: 3, type: 'form-section', title: 'Book a call' },
      { id: 'gone-1', count: 1, type: null, title: '' },
    ]
  );
  const name = sectionNames(sections);
  assert.equal(name(blockId), 'Form: Book a call');
  assert.equal(name('gone-1'), REMOVED_SECTION);
  assert.equal(name('never'), REMOVED_SECTION);
  const twins = sectionNames([
    { blockId: 'x', type: 'contact-form', title: '', count: 1 },
    { blockId: 'y', type: 'contact-form', title: '', count: 1 },
  ]);
  assert.deepEqual(
    [twins('x'), twins('y')],
    ['Contact form', 'Contact form (2)']
  );
});

test('the CSV has a column per question and runs no formula', async () => {
  const list = await allFormAnswers(db, siteId, {});
  list[0].answers.push({
    label: 'Note',
    type: 'text',
    value: 'line one\nline "two"',
  });
  const csv = answersCsv(list, sectionNames(await answerSections(db, siteId)));
  assert.ok(csv.startsWith('﻿Sent at (UTC),Section,Page,Email,Note\r\n'));
  const lines = csv.slice(1).split('\r\n');
  assert.equal(
    lines[1],
    '2026-03-04T10:00:00.000Z,Removed section,/shop,50%_off@example.com,"line one\nline ""two"""'
  );
  assert.equal(
    lines[2],
    `2026-03-03T10:00:00.000Z,Form: Book a call,/,"'=HYPERLINK(""x"")",`
  );
  assert.equal(lines.length, 6);
});

test('the address keeps the filter, and a backwards span is read forwards', () => {
  const read = readAnswerQuery(
    new URLSearchParams(
      'state=b1&q=%20asha%20&from=2026-03-09&to=2026-03-01&tz=-60&page=3'
    )
  );
  assert.deepEqual(read, {
    filter: {
      blockId: 'b1',
      search: 'asha',
      from: '2026-03-01',
      to: '2026-03-09',
      tz: -60,
    },
    page: 3,
  });
  assert.equal(
    answerQuery(read.filter, 2),
    '?from=2026-03-01&to=2026-03-09&tz=-60&q=asha&state=b1&page=2'
  );
  // A link from before the shared table named the section `section`.
  assert.equal(
    readAnswerQuery(new URLSearchParams('section=b2')).filter.blockId,
    'b2'
  );
  assert.deepEqual(readAnswerQuery({ from: 'soon', tz: '99999', page: '-1' }), {
    filter: {
      blockId: undefined,
      search: undefined,
      from: undefined,
      to: undefined,
      tz: 0,
    },
    page: 1,
  });
});

test('deleting takes only this site’s answers', async () => {
  const theirs = await findFormAnswers(db, otherId, {});
  assert.equal(await deleteFormAnswers(db, siteId, [theirs.answers[0].id]), 0);
  const mine = await findFormAnswers(db, siteId, { search: 'ben' });
  assert.equal(
    await deleteFormAnswers(db, siteId, [
      mine.answers[0].id,
      mine.answers[0].id,
      'bad id!',
    ]),
    1
  );
  assert.equal((await findFormAnswers(db, siteId, {})).total, 3);
  assert.equal((await findFormAnswers(db, otherId, {})).total, 1);
  assert.equal(await deleteFormAnswers(db, siteId, []), 0);
});

test('a section taken off the page keeps its name, from the version its answers came from (#703)', async () => {
  const store = siteStore(db, { workspaceId: 'b'.repeat(24) });
  const page = await db
    .prepare('SELECT id FROM pages WHERE site_id = ?1 LIMIT 1')
    .bind(otherId)
    .first<{ id: string }>();
  assert.ok(page);
  const contact = await store.addBlock(page.id, 'contact-form', {
    title: 'Ask me anything',
  });
  const plain = await store.addBlock(page.id, 'contact-form', {});
  assert.ok(contact && plain);
  const version = await store.publish(otherId, 'user-1', null);
  assert.ok(version);
  for (const block of [contact, plain])
    await storeFormAnswer(db, {
      siteId: otherId,
      pagePath: '',
      blockId: block.id,
      version,
      answers: answer('cara@example.com'),
    });
  assert.ok(await store.removeBlock(contact.id));
  assert.ok(await store.removeBlock(plain.id));

  const sections = await answerSections(db, otherId);
  const name = sectionNames(sections);
  assert.equal(name(contact.id), 'Contact form: Ask me anything (removed)');
  assert.equal(name(plain.id), 'Contact form (removed)');
  // An answer whose version holds no such section still has a name.
  assert.equal(name(blockId), REMOVED_SECTION);
  assert.deepEqual(
    sections
      .filter((one) => one.removed)
      .map((one) => one.type)
      .sort(),
    ['contact-form', 'contact-form', null].sort()
  );
});
