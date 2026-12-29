import { randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { d1 } from './database';
import { SITES } from './live-page';
import { SAMPLE_PAGES } from './render-check/samples';

// Live pages change with every deploy (app#1177): a version keeps data, not
// HTML, and the levuche.page Worker draws it with the code it was built
// with, @levuche/ui included. This draws each sample page in
// e2e/render-check/samples.ts as a visitor gets it from the Worker and
// holds it against its drawing in e2e/render-check/drawings/, which is how
// the last release drew it. Any difference fails, page by page, so a ui
// bump or a change to how sections are drawn can't change creators' live
// pages unseen.
//
// When the change is meant: run
//   UPDATE_DRAWINGS=1 npx playwright test render-check --project=desktop
// and commit the drawings with it, so the pull request shows what changes
// on live pages. The stylesheet is left out of the drawing (it is the same
// for every page and large); the HTML carries every class it uses.

test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'Needs a local database and the sites Worker.'
);

const DRAWINGS = join(__dirname, 'render-check', 'drawings');
const UPDATE = Boolean(process.env.UPDATE_DRAWINGS);

const quoted = (text: string) => `'${text.replaceAll("'", "''")}'`;

/**
 * The page as the Worker drew it, ready to hold against another drawing:
 * the run's own handle back to the sample's name (and the sharing
 * picture's name, made from it), the stylesheet out, and
 * one tag to a line so a difference reads as a short diff.
 */
const drawing = (html: string, handle: string, name: string) =>
  html
    .replaceAll(handle, `sample-${name}`)
    // The sharing picture's name is read from its handle too.
    .replace(/\/share-[0-9a-f]{16}\.png/g, '/share-picture.png')
    .replace(/<style[^>]*>[\s\S]*?<\/style>/, '<style>/* site.css */</style>')
    // A clock is drawn for the moment it's read (sites/src/page-clock.ts):
    // its numbers and its date are left out, how it's drawn is held.
    .replace(/data-clock-number="\w+" style="[^"]*"/g, (clock) =>
      clock
        .replace(/--tick-from:\d+;--tick-to:0;/, '--tick-from:N;--tick-to:0;')
        .replace(/animation-duration:\d+s/, 'animation-duration:Ns')
        .replace(/steps\(\d+/, 'steps(N')
        .replace(/iteration-count:\d+/, 'iteration-count:N')
    )
    .replace(/(var\(--page-age, 0\) \* -1s - )[\d.]+s/g, '$1Ns')
    .replace(/<span>\w{3}, \w{3} \d{1,2}<\/span>/g, '<span>Day, Mon 1</span>')
    .replaceAll('><', '>\n<')
    .concat('\n');

test('sample pages draw as the last release drew them', async ({
  request,
}, info) => {
  // Drawn once: the Worker sends the same HTML to every screen.
  test.skip(info.project.name !== 'desktop', 'Drawn in one project only.');
  test.setTimeout(120_000);

  // Each sample goes live on a page of its own, with a handle new to this
  // run so the Worker's cache can't answer with an older drawing.
  const run = randomUUID().slice(0, 6);
  const live = Object.entries(SAMPLE_PAGES).map(([name, snapshot]) => ({
    name,
    snapshot,
    id: `render-check-${name}-${run}`,
    handle: `rc-${run}-${name}`,
  }));
  d1(
    live
      .map(
        ({ id, handle, snapshot }) =>
          // Selling on, as every new page starts (src/lib/db.ts): the
          // column's own default is off, which would list each sample under
          // /staff's "Selling off" with a button too wide for a phone, and
          // e2e/staff-stats.spec.ts shares this database.
          `INSERT INTO sites (id, workspace_id, status, live_version, selling_allowed)
           VALUES (${quoted(id)}, ${quoted(id)}, 'live', 1, 1);
         INSERT INTO handles (handle, site_id, kind)
           VALUES (${quoted(handle)}, ${quoted(id)}, 'site');
         INSERT INTO versions (site_id, number, snapshot, published_by)
           VALUES (${quoted(id)}, 1, ${quoted(JSON.stringify(snapshot))}, 'render-check');`
      )
      .join('\n')
  );

  const changed: string[] = [];
  for (const { name, handle } of live) {
    const answer = await request.get(`${SITES}/${handle}`);
    expect(answer.status(), name).toBe(200);
    const now = drawing(await answer.text(), handle, name);
    const file = join(DRAWINGS, `${name}.html`);
    if (UPDATE) {
      writeFileSync(file, now);
      continue;
    }
    let before = '';
    try {
      before = readFileSync(file, 'utf8');
    } catch {
      // No drawing yet: a new sample page.
    }
    if (now !== before) {
      changed.push(name);
      await info.attach(`${name}.html`, {
        body: now,
        contentType: 'text/html',
      });
    }
  }
  expect(
    changed,
    'These sample pages draw differently from the last release. If the change is meant, run UPDATE_DRAWINGS=1 npx playwright test render-check --project=desktop and commit e2e/render-check/drawings/ (see the app-sites skill).'
  ).toEqual([]);
});
