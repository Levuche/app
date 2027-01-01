import { expect, type Page, test } from '@playwright/test';
import { d1 } from './database';
import { APP, newCreator, setRole, signInAs, teamPage } from './live-page';

/*
 * Files in lessons (docs/COURSES.md, "Files"), asked from a real page of the
 * app, as the lesson editor does: a video goes from the browser to the
 * made-up host (e2e/stand-in-mux.mjs) past the app's own content policy, a
 * PDF is checked and opened, and nobody else gets at either. The editor's
 * own screens have their own spec.
 */
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'needs the stand-in Buildbase server'
);

const PDF = '%PDF-1.7 made up';

interface Said {
  status: number;
  body: {
    ok: boolean;
    reason?: string;
    words?: string;
    media?: { id: string; status: string; tracks: unknown[] };
    upload?: { how: string; url: string };
  };
}

/** Asks one of the routes from the page itself. */
const ask = (
  page: Page,
  path: string,
  init: { method?: string; json?: object; text?: string } = {}
): Promise<Said> =>
  page.evaluate(
    async ([address, { method = 'POST', json, text }]) => {
      const response = await fetch(address, {
        method,
        body: json ? JSON.stringify(json) : text,
        headers: json ? { 'content-type': 'application/json' } : {},
      });
      return { status: response.status, body: await response.json() };
    },
    [path, init] as const
  );

test('a video and a PDF of a lesson: sent, ready, opened, and only by its team', async ({
  page,
  request,
}) => {
  const [owner, editor, viewer] = [newCreator(), newCreator(), newCreator()];
  const id = await teamPage(page, request, owner, { [editor]: 'editor' });
  await setRole(request, id, viewer, 'viewer');
  const files = `/api/sites/${id}/courses/media`;
  const film = {
    kind: 'video',
    fileName: 'made-up.mp4',
    bytes: 600_000,
    seconds: 90,
    language: 'en',
  };

  // Nobody sells here yet.
  const early = await ask(page, files, { json: film });
  expect([early.status, early.body.reason]).toEqual([422, 'no-seller']);
  d1(
    `UPDATE sites SET seller_ref = 'seller-${id}' WHERE workspace_id = '${id}'`
  );

  // An editor may, and the browser sends it past the app.
  await signInAs(page, editor);
  await page.goto(`${APP}/sites/${id}`);
  const started = await ask(page, files, { json: film });
  expect(started.body.upload?.how).toBe('parts');
  const statuses = await page.evaluate(async (url) => {
    const part = async (from: number, to: number) =>
      (
        await fetch(url, {
          method: 'PUT',
          body: new Uint8Array(to - from),
          headers: { 'Content-Range': `bytes ${from}-${to - 1}/600000` },
        })
      ).status;
    return [await part(0, 262_144), await part(262_144, 600_000)];
  }, started.body.upload!.url);
  expect(statuses).toEqual([308, 200]);
  const video = `${files}/${started.body.media!.id}`;
  await expect(async () => {
    const { body } = await ask(page, video);
    expect(body.media?.status).toBe('ready');
    expect(body.media?.tracks).toHaveLength(1);
  }).toPass();

  const paper = await ask(page, files, {
    json: { kind: 'pdf', fileName: 'Notes.pdf', bytes: PDF.length },
  });
  expect(paper.body.upload?.how).toBe('whole');
  const sent = await ask(page, paper.body.upload!.url, {
    method: 'PUT',
    text: PDF,
  });
  expect(sent.body.media?.status).toBe('ready');
  const link = `${APP}${files}/${paper.body.media!.id}/file`;
  const opened = await page.request.get(link);
  expect(await opened.text()).toBe(PDF);
  expect(opened.headers()['content-type']).toBe('application/pdf');
  expect(opened.headers()['content-disposition']).toMatch(/^inline;/);
  const saved = await page.request.get(`${link}?download=1`);
  expect(saved.headers()['content-disposition']).toMatch(/^attachment;/);

  // A file that is harmful says so, and can't be opened.
  const mark = `${PDF} EICAR-STANDARD-ANTIVIRUS-TEST-FILE`;
  const bad = await ask(page, files, {
    json: { kind: 'pdf', fileName: 'Bad.pdf', bytes: mark.length },
  });
  const found = await ask(page, bad.body.upload!.url, {
    method: 'PUT',
    text: mark,
  });
  expect(found.body.media?.status).toBe('blocked');
  const shut = await page.request.get(
    `${APP}${files}/${bad.body.media!.id}/file`
  );
  expect(shut.status()).toBe(409);

  // A viewer may look at the page, and not at these.
  await signInAs(page, viewer);
  await page.goto(`${APP}/sites/${id}`);
  for (const answer of [
    await ask(page, files, { json: film }),
    await ask(page, video),
    await ask(page, `${files}?ids=${started.body.media!.id}`, {
      method: 'GET',
    }),
  ])
    expect([answer.status, answer.body.reason]).toEqual([403, 'not-allowed']);
  expect((await page.request.get(link)).status()).toBe(403);

  // Someone else's page has none of them, whatever it asks for.
  const other = newCreator();
  const theirs = await teamPage(page, request, other);
  const stolen = await ask(
    page,
    `/api/sites/${theirs}/courses/media/${started.body.media!.id}`
  );
  expect([stolen.status, stolen.body.reason]).toEqual([404, 'gone']);

  // A message nobody signed is refused, and so is another site's request.
  const forged = await request.post(`${APP}/api/webhooks/video`, {
    data: { type: 'video.asset.ready', data: { id: 'x' } },
  });
  expect(forged.status()).toBe(401);
  const elsewhere = await page.request.post(
    `${APP}/api/sites/${theirs}/courses/media`,
    {
      data: film,
      headers: { 'sec-fetch-site': 'cross-site' },
    }
  );
  expect(elsewhere.status()).toBe(403);
});
