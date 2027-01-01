// The lesson's and Publish's screens as they're first drawn: what a new
// lesson shows, a viewer, each kind, and what stands in the way of a publish.
// What a press does is in e2e/courses-lessons.spec.ts. Run with `npm test`.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import '../../../../../../../test/load-app.ts';
import type { Lesson } from '@/lib/courses/builder/lesson';
import type { PublishCheck } from '@/lib/courses/content-store';
import type { Block, Question } from '@/lib/courses/words';

// Server actions are an address in the browser; here they're never called.
registerHooks({
  load(url, context, next) {
    return /\/(courses\/actions|media-actions)\.ts$/.test(url)
      ? {
          format: 'module',
          shortCircuit: true,
          source: [
            ...['writeLesson', 'readLesson', 'putBackVersion', 'fillLesson'],
            ...['lessonVersions', 'readVersion', 'checkCourse'],
            ...['publishCourse', 'saveCaptions', 'watchMedia', 'readCaptions'],
            ...['checkCaptions', 'removeCaptions', 'saveCourse'],
          ]
            .map((name) => `export const ${name} = async () => null;`)
            .join('\n'),
        }
      : next(url, context);
  },
});
const { createElement } = await import('react');
const { renderToStaticMarkup } = await import('react-dom/server');
const { AppRouterContext } =
  await import('next/dist/shared/lib/app-router-context.shared-runtime.js');
const { LessonEditor } = await import('./lesson-editor.tsx');
const { PublishForm } = await import('../publish-form.tsx');

const EMPTY: Lesson = {
  title: 'Your first loaf',
  rules: { required: true, preview: false, availability: [] },
  body: { blocks: [], questions: [] },
};
const draw = (more: object = {}) =>
  renderToStaticMarkup(
    createElement(LessonEditor, {
      workspaceId: 'ws',
      courseId: 'c',
      itemId: 'i',
      kind: 'lesson',
      lesson: EMPTY,
      rev: 0,
      startId: 'start',
      files: [],
      language: 'en',
      courseWay: undefined,
      sectionFree: false,
      others: [],
      canEdit: true,
      ...more,
    })
  );
const count = (html: string, what: RegExp) =>
  (html.match(new RegExp(what, 'g')) ?? []).length;
const withParts = (...blocks: Block[]): Lesson => ({
  ...EMPTY,
  body: { blocks, questions: [] },
});

test('a new lesson: one box to write in, one button for a video', () => {
  const html = draw();
  assert.equal(count(html, /data-card="/), 1);
  assert.match(html, /data-card="text"/);
  assert.equal(count(html, /data-add-quick="video"/), 1);
  assert.match(html, />Add a video</);
  // Nothing wrong is said before anything was written.
  assert.doesNotMatch(html, /data-not-saved|data-clash|data-save-failed/);
});

test('a viewer reads it all and has nothing to press', () => {
  const html = draw({
    canEdit: false,
    lesson: withParts(
      { id: 'a', type: 'checklist', items: [{ id: '1', text: 'Flour' }] },
      { id: 'b', type: 'video', media: 'm' }
    ),
  });
  assert.equal(count(html, /data-card="/), 2);
  for (const gone of [
    /data-handle/,
    /data-add-/,
    /data-choose-file/,
    /data-captions-open/,
    /data-version-back/,
  ])
    assert.doesNotMatch(html, gone);
  assert.match(
    html,
    /disabled=""[^>]*value="Flour"|value="Flour"[^>]*disabled/
  );
  // An empty lesson is said to be empty, not drawn as a box.
  assert.match(draw({ canEdit: false }), /Nothing in it yet/);
});

test('YouTube says that it needs a free lesson, until it’s one', () => {
  const lesson = withParts({
    id: 'a',
    type: 'embed',
    url: 'https://youtu.be/dQw4w9WgXcQ',
  });
  assert.match(draw({ lesson }), /data-youtube-not-free/);
  assert.doesNotMatch(
    draw({ lesson, sectionFree: true }),
    /data-youtube-not-free/
  );
  const free = { ...lesson, rules: { ...lesson.rules, preview: true } };
  assert.doesNotMatch(draw({ lesson: free }), /data-youtube-not-free/);
  const vimeo = withParts({
    id: 'a',
    type: 'embed',
    url: 'https://vimeo.com/76979871',
  });
  assert.doesNotMatch(draw({ lesson: vimeo }), /data-youtube-not-free/);
});

test('a quiz counts its points and names the question nobody can pass', () => {
  const question = (id: string, more: Partial<Question>): Question => ({
    id,
    type: 'true_false',
    text: 'Made up?',
    points: 2,
    right: true,
    ...more,
  });
  const html = draw({
    kind: 'quiz',
    lesson: {
      ...EMPTY,
      body: {
        blocks: [],
        questions: [
          question('q1', {}),
          question('q2', { right: undefined }),
          question('q3', { type: 'long_text', right: undefined }),
        ],
        quiz: { show_answers: 'never', shuffle: false },
      },
    },
  });
  assert.match(html, /data-quiz-check="1"/);
  assert.match(html, /3 questions, 6 points in all/);
  assert.match(html, /Go to question 2/);
  assert.match(html, /data-question-trouble="no-right-answer"/);
  // A new one has its first question ready.
  const fresh = draw({ kind: 'quiz' });
  assert.equal(count(fresh, /data-question="one_answer"/), 1);
  assert.doesNotMatch(fresh, /data-quiz-check/);
});

test('an assignment asks for words or a link, and says who looks', () => {
  const html = draw({ kind: 'assignment' });
  assert.match(html, /data-add-quick="file"/);
  assert.equal(
    count(html, /type="checkbox" class="peer sr-only" checked=""/),
    2
  );
  assert.doesNotMatch(html, /Mark as done/);
});

test('a file that failed says why, one that is gone can be chosen again', () => {
  const file = {
    id: 'm',
    kind: 'pdf',
    fileName: 'recipe.pdf',
    bytes: 2_000_000,
    seconds: null,
    width: null,
    height: null,
    posterSeconds: null,
    status: 'failed',
    reason: 'wrong-type',
    words: 'This isn’t a PDF.',
    createdAt: '2027-01-01T00:00:00.000Z',
    tracks: [],
  };
  const lesson = withParts({ id: 'a', type: 'pdf', media: 'm' });
  const failed = draw({ lesson, files: [file] });
  assert.match(failed, /This isn’t a PDF/);
  assert.match(failed, /Use another file/);
  const gone = draw({ lesson });
  assert.match(gone, /Choose it again/);
  assert.match(gone, /data-choose-file="pdf"/);
});

/* ----------------------------------------------------------- publishing */

const CHECK: PublishCheck = {
  draftRev: 4,
  stops: [],
  losses: [],
  changed: true,
  live: {
    number: 1,
    publishedAt: '2027-01-01T09:00:00.000Z',
    publishedBy: 'user-1',
  },
  items: [{ id: 'a', title: 'One', kind: 'lesson' }],
  changes: [
    {
      item: 'a',
      title: 'One',
      kind: 'lesson',
      what: ['inside', 'title'],
      was: 'Uno',
    },
    { item: 'b', title: 'Two', kind: 'quiz', what: ['removed'] },
  ],
  detailsChanged: true,
  hints: [],
  offers: [{ id: 'o', name: 'Basic' }],
};
const publish = (check: Partial<PublishCheck> = {}, more: object = {}) =>
  renderToStaticMarkup(
    createElement(
      AppRouterContext.Provider,
      { value: { refresh() {} } as never },
      createElement(PublishForm, {
        workspaceId: 'ws',
        courseId: 'c',
        first: { ...CHECK, ...check },
        takenDown: false,
        canPublish: true,
        freeLesson: true,
        ...more,
      })
    )
  );

test('Publish lists what changes, by name', () => {
  const html = publish();
  assert.match(html, /data-publish="ready"/);
  assert.match(html, /data-change="inside title"/);
  assert.match(html, /It was called “Uno”/);
  assert.match(html, /data-change="removed"/);
  assert.match(html, /details or its rules for finishing/);
  assert.match(html, /data-publish-go/);
  assert.doesNotMatch(html, /data-hints|data-losses|data-stops/);
});

test('what stands in the way is a list with a way there, and no press', () => {
  const html = publish({
    stops: [
      { code: 'no-content', item: 'a' },
      { code: 'claim-no-proof' },
      { code: 'waits-in-a-circle', item: 'a' },
    ],
  });
  assert.match(html, /data-publish="stopped"/);
  assert.match(html, /href="\/sites\/ws\/selling\/courses\/c\/a"/);
  assert.match(html, /courses\/c\/details"/);
  assert.match(html, /courses\/c\/schedule"/);
  assert.match(
    html,
    /<button[^>]*disabled=""[^>]*data-publish-go|data-publish-go[^>]*disabled=""/
  );
});

test('the first time, nothing to publish, a viewer, and a course taken down', () => {
  const first = publish({ live: null });
  assert.match(first, /1 lesson will be there/);
  assert.doesNotMatch(first, /What’s new/);
  const nothing = publish({
    changed: false,
    changes: [],
    detailsChanged: false,
  });
  assert.match(nothing, /data-nothing/);
  assert.doesNotMatch(nothing, /data-publish-go/);
  assert.match(
    publish({ changes: [], detailsChanged: false }),
    /Only things learners don’t see/
  );
  const viewer = publish({}, { canPublish: false });
  assert.doesNotMatch(viewer, /data-publish-go/);
  assert.match(viewer, /can publish/);
  assert.doesNotMatch(publish({}, { takenDown: true }), /data-publish-go/);
});

test('people who would lose lessons are asked about, with nothing picked', () => {
  const html = publish({ losses: [{ offer: 'o', items: ['a'] }] });
  assert.match(html, /Basic: One/);
  assert.equal(count(html, /name="old-buyers"/), 2);
  assert.doesNotMatch(html, /name="old-buyers"[^>]*checked=""/);
});
