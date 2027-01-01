'use client';

import {
  type DragEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { PlayIcon, PlusIcon, UndoIcon } from '@/components/app-icons';
import { Banner } from '@/components/app-ui/banner';
import { Button } from '@/components/app-ui/button';
import { TextField } from '@/components/app-ui/field';
import { Tip } from '@/components/app-ui/tooltip';
import { useToast } from '@/components/app-ui/toast';
import { cn } from '@levuche/kit';
import { kindOfFile } from '@/lib/courses/builder/import';
import {
  copyOne,
  fieldOf,
  type Lesson,
  type LessonForm,
  lessonOf,
  listed,
  type ListName,
  moveBy,
  type PartKind,
  putIn,
  standsAfter,
  startPart,
  startQuestion,
  type StepKind,
  takeOut,
  withFile,
} from '@/lib/courses/builder/lesson';
import type { MediaView } from '@/lib/courses/builder/media';
import { problemAt } from '@/lib/courses/builder/problems';
import { lengthWords } from '@/lib/courses/builder/say';
import {
  type Block,
  type CourseRules,
  mediaIn,
  type Problem,
  type Question,
} from '@/lib/courses/words';
import { COURSE_WORDS } from '@/lib/courses-copy';
import { SaveNotes } from '../save-notes';
import { useOnItsWay, useUploads } from '../uploads';
import { useRowDrag } from '../use-row-drag';
import { DoneRules } from './done-rules';
import { AddPart, Card, type CardAsks } from './item-list';
import { LessonContext, type LessonPlace } from './lesson-context';
import { PartBody } from './part-body';
import { QuestionForm } from './question-form';
import { QuizCheck, QuizPreview, QuizRules } from './quiz-form';
import { TaskForm } from './task-form';
import { useFiles } from './use-files';
import { type LessonEdit, useLesson } from './use-lesson';
import { Versions } from './versions';

const WORDS = COURSE_WORDS.lesson;
const QUIZ = COURSE_WORDS.quiz;
type One = Block | Question;
interface Gone {
  list: ListName;
  one: One;
  after: string | null;
  name: string;
}

/** Where writing starts in a new card; an input for the rest. */
const WRITES: Partial<Record<One['type'], string>> = {
  text: '[role=textbox]',
  question: 'textarea',
  one_answer: 'textarea',
  several_answers: 'textarea',
  true_false: 'textarea',
  short_text: 'textarea',
  number: 'textarea',
  long_text: 'textarea',
  callout: 'textarea',
  code_text: 'textarea',
  item_ref: 'select',
};

const kindName = (list: ListName, one: One) =>
  list === 'questions'
    ? QUIZ.question
    : (n: number) =>
        WORDS.partOf(
          one.type in WORDS.parts
            ? WORDS.parts[one.type as PartKind]
            : COURSE_WORDS.itemKinds.unknown,
          n
        );

/**
 * One lesson, quiz or assignment (docs/COURSES.md, "The builder"): what's in
 * it in order, each part written in place and saved by itself. A new lesson
 * is one box to write in and one button for a video; the rest comes when
 * it's asked for.
 */
export function LessonEditor({
  workspaceId,
  courseId,
  itemId,
  kind,
  lesson,
  rev,
  startId,
  files: first,
  language,
  courseWay,
  sectionFree,
  others,
  canEdit,
}: {
  workspaceId: string;
  courseId: string;
  itemId: string;
  kind: StepKind;
  lesson: Lesson;
  rev: number;
  /** For the box that an empty lesson starts with. */
  startId: string;
  files: MediaView[];
  language: string;
  courseWay: CourseRules['completion'];
  sectionFree: boolean;
  others: { id: string; title: string }[];
  canEdit: boolean;
}) {
  const edit = useLesson({
    workspaceId,
    courseId,
    itemId,
    kind,
    lesson,
    rev,
    startId,
    language,
    canEdit,
  });
  const { typed, change, set, problems } = edit;
  const ids = useMemo(
    () =>
      [
        ...new Set(mediaIn(lessonOf(typed, kind).body).map((one) => one.media)),
      ].filter(Boolean),
    [typed, kind]
  );
  const files = useFiles({ workspaceId, first, ids, canEdit });
  const uploads = useUploads();
  const toast = useToast();

  // While this lesson is open its files go into the part they're for.
  const { put } = files;
  useEffect(
    () =>
      canEdit
        ? uploads.open(itemId, (job, media) => {
            put(media);
            change((form) => {
              const next = job.block
                ? withFile(form, job.block, job.kind, media.id)
                : putIn(
                    form,
                    'parts',
                    { ...startPart(job.kind), media: media.id } as Block,
                    listed(form, 'parts').at(-1)?.id ?? null
                  );
              // Its part was deleted meanwhile: so was the file.
              return next ?? form;
            });
            return true;
          })
        : undefined,
    [canEdit, uploads, itemId, put, change]
  );

  const free = sectionFree || (typed['rules.preview'] ?? false);
  const place = useMemo<LessonPlace>(
    () => ({
      workspaceId,
      courseId,
      itemId,
      language,
      canEdit,
      free,
      files,
      others,
    }),
    [workspaceId, courseId, itemId, language, canEdit, free, files, others]
  );
  const disabled = !canEdit;
  const seconds = ids.reduce(
    (sum, id) => sum + (files.get(id)?.seconds ?? 0),
    0
  );

  const back = async (version: string, number: number) => {
    const before = await edit.putBack(version);
    if (typeof before === 'string') return before;
    toast.show(COURSE_WORDS.versions.done(number), {
      action: {
        label: COURSE_WORDS.outline.undo,
        run: () => change(() => before),
      },
    });
    return null;
  };

  const parts = (more: Partial<ListProps> = {}) => (
    <ItemList list="parts" edit={edit} {...more} />
  );
  const card = 'border-lv-line flex min-w-0 flex-col gap-4 border-t pt-5';
  const heading = (words: string) => (
    <h3 className="font-app-display text-lead m-0 font-semibold">{words}</h3>
  );
  return (
    <LessonContext.Provider value={place}>
      <div
        data-lesson={kind}
        data-save={edit.state}
        className="flex max-w-180 min-w-0 flex-col gap-6"
      >
        {canEdit ? (
          <SaveNotes
            state={edit.state}
            message={edit.message}
            clash={edit.clash && clashNames(edit.clash, typed)}
            onAgain={edit.again}
            onChoose={edit.choose}
          />
        ) : null}
        <div className="flex min-w-0 flex-col gap-2">
          <TextField
            label={WORDS.name}
            value={typed.title}
            maxLength={150}
            dir="auto"
            disabled={disabled}
            error={problemAt(problems.title, 'title')}
            onChange={(event) => set({ title: event.target.value })}
            className="max-w-full"
            data-lesson-name
          />
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
            <p className="text-lv-text-2 m-0" data-lesson-length>
              {seconds ? WORDS.length(lengthWords(seconds)) : ''}
            </p>
            <Versions onPutBack={back} />
          </div>
        </div>

        {kind === 'lesson' ? (
          parts()
        ) : kind === 'assignment' ? (
          <section className="flex min-w-0 flex-col gap-4">
            {heading(COURSE_WORDS.task.what)}
            <p className="text-lv-text-2 m-0">{COURSE_WORDS.task.whatHint}</p>
            {parts({ quick: 'file' })}
          </section>
        ) : (
          <>
            <QuizIntro edit={edit}>{parts()}</QuizIntro>
            <section className="flex min-w-0 flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                {heading(QUIZ.questions)}
                <QuizPreview form={typed} />
              </div>
              <ItemList list="questions" edit={edit} />
              <QuizCheck form={typed} goTo={goTo} />
            </section>
            <section className={card}>
              {heading(QUIZ.rules)}
              <QuizRules
                form={typed}
                problems={problems}
                disabled={disabled}
                set={set}
              />
            </section>
          </>
        )}
        {kind === 'assignment' ? (
          <section className={card}>
            <TaskForm form={typed} disabled={disabled} set={set} />
          </section>
        ) : null}
        <section className={card}>
          {heading(COURSE_WORDS.done.settings)}
          <DoneRules
            kind={kind}
            form={typed}
            problems={problems}
            courseWay={courseWay}
            sectionFree={sectionFree}
            disabled={disabled}
            set={set}
          />
        </section>
      </div>
    </LessonContext.Provider>
  );
}

/** Puts the cursor in a card, which may be far up the screen. */
function goTo(id: string) {
  const card = document.querySelector<HTMLElement>(
    `[data-item="${CSS.escape(id)}"]`
  );
  card?.scrollIntoView({ block: 'center' });
  card
    ?.querySelector<HTMLElement>('textarea, input, [role=textbox]')
    ?.focus({ preventScroll: true });
}

/** What both changed, in the words that stand above it. */
function clashNames(names: (keyof LessonForm)[], form: LessonForm): string[] {
  const named = (list: ListName, id: string) => {
    const all = listed(form, list);
    const at = all.findIndex((one) => one.id === id);
    return at < 0 ? WORDS.deletedPart : kindName(list, all[at])(at + 1);
  };
  return [
    ...new Set(
      names.map((name) => {
        const [what, rest] = name.split(/\.(.*)/s);
        switch (what) {
          case 'part':
            return named('parts', rest);
          case 'question':
            return named('questions', rest);
          case 'title':
            return WORDS.name;
          case 'notes':
            return COURSE_WORDS.done.notes;
          case 'quiz':
            return QUIZ.rules;
          case 'task':
            return COURSE_WORDS.task.answers;
          default:
            return COURSE_WORDS.done.settings;
        }
      })
    ),
  ];
}

/** A quiz's own words before its questions, folded away while there are none. */
function QuizIntro({
  edit,
  children,
}: {
  edit: LessonEdit;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(
    () => listed(edit.typed, 'parts').length > 0
  );
  const some = listed(edit.typed, 'parts').length > 0;
  if (!open && !some)
    return (
      <span>
        <Button
          look="ghost"
          onClick={() => {
            edit.change((form) =>
              putIn(form, 'parts', startPart('text'), null)
            );
            setOpen(true);
          }}
          data-quiz-intro
        >
          <PlusIcon size={16} />
          {QUIZ.introAdd}
        </Button>
      </span>
    );
  return (
    <section className="flex min-w-0 flex-col gap-4">
      <h3 className="font-app-display text-lead m-0 font-semibold">
        {QUIZ.intro}
      </h3>
      {children}
    </section>
  );
}

interface ListProps {
  list: ListName;
  edit: LessonEdit;
  /** What the first button adds; a lesson's is a video. */
  quick?: 'video' | 'file';
}

/** The parts, or the questions, in order, and every way to change that. */
function ItemList({ list, edit, quick = 'video' }: ListProps) {
  const { typed, change } = edit;
  const toast = useToast();
  const uploads = useUploads();
  const going = useOnItsWay();
  const ref = useRef<HTMLOListElement>(null);
  const add = useRef<HTMLDialogElement>(null);
  /** Where the sheet's pick goes: after this one. */
  const addAfter = useRef<string | null>(null);
  const [gone, setGone] = useState<readonly Gone[]>([]);
  const [said, setSaid] = useState('');
  const [over, setOver] = useState(false);
  const focus = useRef<{ id: string; part: string; choose?: boolean } | null>(
    null
  );
  const all = listed(typed, list) as One[];
  const canEdit = edit.canEdit;

  useEffect(() => {
    const wanted = focus.current;
    if (!wanted) return;
    const card = ref.current?.querySelector(
      `[data-item="${CSS.escape(wanted.id)}"]`
    );
    // A text box comes a moment after its card: then this runs again.
    const part = card?.querySelector<HTMLElement>(wanted.part);
    if (!card || !part) return;
    focus.current = null;
    part.focus();
    // Somebody who asked for a video wants to choose it, not to press again.
    if (wanted.choose)
      card.querySelector<HTMLInputElement>('[data-file-input]')?.click();
  });

  // What is newest when a card asks: its own asks never change.
  const now = useRef({ all, going, typed });
  useEffect(() => {
    now.current = { all, going, typed };
  });
  const nameOf = useCallback(
    (id: string) => {
      const at = now.current.all.findIndex((one) => one.id === id);
      const one = now.current.all[at];
      return one ? kindName(list, one)(at + 1) : '';
    },
    [list]
  );

  const putBack = useCallback(
    (last: Gone) => {
      change((form) => putIn(form, last.list, last.one as never, last.after));
      setGone((was) => was.filter((one) => one !== last));
      focus.current = { id: last.one.id, part: '[data-handle]' };
      setSaid(WORDS.isBack(last.name));
    },
    [change]
  );

  const grabbed = useRowDrag({
    list: ref,
    items: () =>
      now.current.all.map((one) => ({
        id: one.id,
        parent: null,
        kind: 'lesson',
      })) as never,
    onDrop: (id, to) => {
      const name = nameOf(id);
      change((form) => {
        const one = form[fieldOf(list, id)] as One | undefined;
        return one ? putIn(form, list, one as never, to.after) : form;
      });
      setSaid(
        WORDS.movedTo(
          name,
          1 +
            now.current.all
              .filter((one) => one.id !== id)
              .findIndex((one) => one.id === to.after) +
            1,
          now.current.all.length
        )
      );
    },
  });
  const grab = useRef(grabbed.grab);
  useEffect(() => {
    grab.current = grabbed.grab;
  });

  const openAdd = useCallback((after: string | null) => {
    addAfter.current = after;
    add.current?.showModal();
  }, []);
  const insert = useCallback(
    (one: One, after: string | null) => {
      change((form) => putIn(form, list, one as never, after));
      focus.current =
        'media' in one && !one.media
          ? { id: one.id, part: '[data-choose-file]', choose: true }
          : { id: one.id, part: WRITES[one.type] ?? 'input' };
    },
    [change, list]
  );

  const asks = useMemo<CardAsks>(
    () => ({
      by: (id, by) => {
        const name = nameOf(id);
        const { all: before, typed: form } = now.current;
        const at = before.findIndex((one) => one.id === id);
        if (!moveBy(form, list, id, by)) return setSaid(WORDS.cantMove);
        change((latest) => moveBy(latest, list, id, by) ?? latest);
        focus.current = { id, part: '[data-handle]' };
        setSaid(WORDS.movedTo(name, at + 1 + by, before.length));
      },
      copy: (id) => {
        const copy = copyOne(now.current.typed, list, id);
        if (!copy) return;
        const made = copy.form[fieldOf(list, copy.id)] as One;
        insert(made, id);
        toast.show(WORDS.copied);
      },
      remove: (id) => {
        const { typed: form, all: before, going: sending } = now.current;
        const one = form[fieldOf(list, id)] as One | undefined;
        if (!one) return;
        const last: Gone = {
          list,
          one,
          after: standsAfter(form, list, id),
          name: nameOf(id),
        };
        change((latest) => takeOut(latest, list, id));
        for (const upload of sending)
          if (upload.job?.block === id) uploads.stop(upload.id);
        setGone((was) => [...was, last]);
        const at = before.findIndex((other) => other.id === id);
        const next = before[at + 1] ?? before[at - 1];
        if (next) focus.current = { id: next.id, part: '[data-handle]' };
        toast.show(WORDS.removed(last.name), {
          detail: WORDS.removedDetail,
          action: { label: WORDS.putBack, run: () => putBack(last) },
        });
      },
      grab: (id, event) => grab.current(id, event),
      addBefore: (id) => {
        const after = standsAfter(now.current.typed, list, id);
        if (list === 'questions') insert(startQuestion('one_answer'), after);
        else openAdd(after);
      },
    }),
    [change, insert, list, nameOf, openAdd, putBack, toast, uploads]
  );

  const draw = useCallback(
    (one: One, problems: readonly Problem[] | undefined) => {
      const save = (next: One) =>
        change(
          (form) => ({ ...form, [fieldOf(list, next.id)]: next }) as LessonForm
        );
      return list === 'questions' ? (
        <QuestionForm
          question={one as Question}
          onChange={save}
          problems={problems}
        />
      ) : (
        <PartBody part={one as Block} onChange={save} problems={problems} />
      );
    },
    [change, list]
  );

  const last = all.at(-1)?.id ?? null;
  const addFiles = (event: DragEvent) => {
    event.preventDefault();
    setOver(false);
    for (const file of event.dataTransfer.files) {
      const part = startPart(kindOfFile(file.name, file.type));
      change((form) =>
        putIn(form, 'parts', part, listed(form, 'parts').at(-1)?.id ?? null)
      );
      uploads.add([
        {
          ...edit.where,
          kind: part.type as 'file',
          file,
          block: part.id,
        },
      ]);
    }
  };
  const undo = gone.at(-1);
  return (
    <div
      data-list={list}
      className={cn(
        'flex min-w-0 flex-col gap-3',
        over && 'outline-lv-brand rounded-app-lg outline-2 outline-dashed'
      )}
      {...(canEdit && list === 'parts'
        ? {
            onDragOver: (event: DragEvent) => {
              if (!event.dataTransfer.types.includes('Files')) return;
              event.preventDefault();
              setOver(true);
            },
            onDragLeave: (event: DragEvent) => {
              if (
                !event.currentTarget.contains(
                  event.relatedTarget as Node | null
                )
              )
                setOver(false);
            },
            onDrop: addFiles,
          }
        : {})}
    >
      <p aria-live="polite" className="sr-only" data-list-said>
        {said}
      </p>
      {all.length ? (
        <ol ref={ref} className="m-0 flex list-none flex-col gap-2 p-0">
          {all.map((one, i) => (
            <Card
              key={one.id}
              list={list}
              one={one}
              n={i + 1}
              name={kindName(list, one)(i + 1)}
              canEdit={canEdit}
              carried={grabbed.dragged?.id === one.id}
              drop={
                grabbed.dragged?.over === one.id ? grabbed.dragged.where : null
              }
              asks={asks}
              draw={draw}
            />
          ))}
        </ol>
      ) : (
        <p className="text-lv-text-2 m-0">
          {list === 'questions' ? QUIZ.empty : WORDS.empty}
        </p>
      )}
      {canEdit ? (
        <div className="flex flex-wrap items-center gap-2">
          {list === 'questions' ? (
            <Button
              look="primary"
              onClick={() => insert(startQuestion('one_answer'), last)}
              data-add-question
            >
              <PlusIcon size={16} />
              {QUIZ.add}
            </Button>
          ) : (
            <>
              <Button
                onClick={() => insert(startPart(quick), last)}
                data-add-quick={quick}
              >
                {quick === 'video' ? (
                  <PlayIcon size={16} />
                ) : (
                  <PlusIcon size={16} />
                )}
                {quick === 'video' ? WORDS.addVideo : COURSE_WORDS.task.example}
              </Button>
              <Button look="ghost" onClick={() => openAdd(last)} data-add-more>
                <PlusIcon size={16} />
                {WORDS.addMore}
              </Button>
            </>
          )}
          {undo ? (
            <Tip label={`${WORDS.undo}: ${undo.name}`}>
              <Button look="ghost" onClick={() => putBack(undo)} data-undo>
                <UndoIcon size={16} />
                {WORDS.undo}
              </Button>
            </Tip>
          ) : null}
        </div>
      ) : null}
      {canEdit && list === 'parts' ? (
        <AddPart
          ref={add}
          onPick={(picked) => insert(startPart(picked), addAfter.current)}
        />
      ) : null}
    </div>
  );
}

/** Instead of the editor, for what a newer app wrote. */
export function NewerLesson() {
  return (
    <div data-lesson-newer>
      <Banner tone="info" title={COURSE_WORDS.itemKinds.unknown}>
        {WORDS.newer}
      </Banner>
    </div>
  );
}
