'use client';

import { useId, useRef, useState } from 'react';
import { EyeIcon } from '@/components/app-icons';
import { Button } from '@/components/app-ui/button';
import { Checkbox, Radio, Switch } from '@/components/app-ui/choice';
import { Dialog, DialogActions } from '@/components/app-ui/dialog';
import { SelectField, TextArea, TextField } from '@/components/app-ui/field';
import {
  checkOne,
  type LessonForm,
  listed,
} from '@/lib/courses/builder/lesson';
import { problemAt } from '@/lib/courses/builder/problems';
import { isRight, questionTrouble } from '@/lib/courses/marking';
import { needsPerson } from '@/lib/courses/progress';
import {
  type Answer,
  type Problem,
  type Question,
  SHOW_ANSWERS,
} from '@/lib/courses/words';
import { COURSE_WORDS } from '@/lib/courses-copy';
import { FilePicture } from './file-box';
import { NumberField } from './question-form';

const WORDS = COURSE_WORDS.quiz;

/** What of a quiz can be asked now, and what isn't finished. */
function asked(form: LessonForm) {
  const all = listed(form, 'questions').map((one, i) => {
    const read = checkOne('questions', one);
    return {
      n: i + 1,
      id: one.id,
      question: read.state === 'ready' ? (read.value as Question) : null,
      empty: read.state === 'empty',
    };
  });
  return {
    ready: all.flatMap(({ n, question }) =>
      question ? [{ n, question }] : []
    ),
    stuck: all.filter(
      ({ question, empty }) =>
        !empty && (!question || questionTrouble(question) !== null)
    ),
    unfinished: all.filter(({ question, empty }) => !question && !empty).length,
  };
}

/** How many questions and points, and which can't be answered right yet. */
export function QuizCheck({
  form,
  goTo,
}: {
  form: LessonForm;
  goTo: (id: string) => void;
}) {
  const { ready, stuck } = asked(form);
  const byHand = ready.filter(({ question }) => needsPerson(question)).length;
  const points = ready.reduce((sum, { question }) => sum + question.points, 0);
  if (!ready.length && !stuck.length) return null;
  return (
    <div
      data-quiz-check={stuck.length}
      className="bg-lv-surface-2 rounded-app-lg flex min-w-0 flex-col gap-2 p-3"
    >
      <p className="m-0 font-semibold">{WORDS.count(ready.length, points)}</p>
      <p role="status" className={stuck.length ? 'text-lv-danger m-0' : 'm-0'}>
        {stuck.length ? WORDS.checkup.some(stuck.length) : WORDS.checkup.good}
      </p>
      {stuck.length ? (
        <div className="flex flex-wrap gap-2">
          {stuck.map(({ id, n }) => (
            <Button key={id} size="sm" onClick={() => goTo(id)}>
              {WORDS.checkup.go(n)}
            </Button>
          ))}
        </div>
      ) : null}
      {byHand ? (
        <p className="text-lv-text-2 m-0">{WORDS.checkup.hand(byHand)}</p>
      ) : null}
    </div>
  );
}

/** Pass mark, tries, when right answers show, and the order. */
export function QuizRules({
  form,
  problems,
  disabled,
  set,
}: {
  form: LessonForm;
  problems: Partial<Record<keyof LessonForm, Problem[]>>;
  disabled: boolean;
  set: (patch: Partial<LessonForm>) => void;
}) {
  const wrong = (name: 'pass_mark_percent' | 'tries') =>
    problemAt(problems[`quiz.${name}`], `quiz.${name}`);
  return (
    <div className="flex min-w-0 flex-col gap-4" data-quiz-rules>
      <div className="grid gap-3 sm:grid-cols-2">
        <NumberField
          label={WORDS.pass}
          hint={WORDS.passHint}
          optional
          whole
          min={1}
          max={100}
          value={form['quiz.pass_mark_percent']}
          disabled={disabled}
          error={wrong('pass_mark_percent')}
          onChange={(value) => set({ 'quiz.pass_mark_percent': value })}
        />
        <NumberField
          label={WORDS.tries}
          hint={WORDS.triesHint}
          optional
          whole
          min={1}
          max={100}
          value={form['quiz.tries']}
          disabled={disabled}
          error={wrong('tries')}
          onChange={(value) => set({ 'quiz.tries': value })}
        />
      </div>
      <SelectField
        label={WORDS.show}
        hint={WORDS.showHint}
        value={form['quiz.show_answers'] ?? 'after_sending'}
        disabled={disabled}
        onChange={(event) =>
          set({
            'quiz.show_answers': event.target
              .value as LessonForm['quiz.show_answers'],
          })
        }
      >
        {SHOW_ANSWERS.map((one) => (
          <option key={one} value={one}>
            {WORDS.shows[one]}
          </option>
        ))}
      </SelectField>
      <Switch
        label={WORDS.shuffle}
        checked={form['quiz.shuffle'] ?? false}
        disabled={disabled}
        onChange={(event) => set({ 'quiz.shuffle': event.target.checked })}
      />
    </div>
  );
}

function mixed<One>(all: readonly One[]): One[] {
  const left = [...all];
  return all.map(
    () => left.splice(Math.floor(Math.random() * left.length), 1)[0]
  );
}

/** The quiz as people see it, marked in the browser. Nothing is kept. */
export function QuizPreview({ form }: { form: LessonForm }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [round, setRound] = useState<{
    key: number;
    questions: Question[];
    unfinished: number;
  } | null>(null);
  const start = () => {
    const { ready, unfinished } = asked(form);
    const questions = ready.map(({ question }) => question);
    const mix = form['quiz.shuffle'];
    setRound((was) => ({
      key: (was?.key ?? 0) + 1,
      unfinished,
      questions: mix
        ? mixed(questions).map((one) =>
            one.options ? { ...one, options: mixed(one.options) } : one
          )
        : questions,
    }));
  };
  return (
    <>
      <Button
        onClick={() => {
          start();
          dialog.current?.showModal();
        }}
        data-quiz-try
      >
        <EyeIcon size={16} />
        {WORDS.preview.open}
      </Button>
      <Dialog
        ref={dialog}
        id="quiz-preview"
        title={WORDS.preview.title}
        under={WORDS.preview.intro}
        detail
        onClose={() => setRound(null)}
      >
        {round ? (
          <Try
            key={round.key}
            questions={round.questions}
            unfinished={round.unfinished}
            mark={form['quiz.pass_mark_percent']}
            shows={form['quiz.show_answers'] ?? 'after_sending'}
            onAgain={start}
            onClose={() => dialog.current?.close()}
          />
        ) : null}
      </Dialog>
    </>
  );
}

function Try({
  questions,
  unfinished,
  mark,
  shows,
  onAgain,
  onClose,
}: {
  questions: readonly Question[];
  unfinished: number;
  mark: number | undefined;
  shows: NonNullable<LessonForm['quiz.show_answers']>;
  onAgain: () => void;
  onClose: () => void;
}) {
  const [answers, setAnswers] = useState<Readonly<Record<string, Answer>>>({});
  const [sent, setSent] = useState(false);
  const result = useRef<HTMLParagraphElement>(null);
  const marked = questions.map((question) => ({
    question,
    right: isRight(question, answers[question.id] ?? null),
  }));
  const counted = marked.filter((one) => one.right !== null);
  const most = counted.reduce((sum, { question }) => sum + question.points, 0);
  const got = counted.reduce(
    (sum, { question, right }) => sum + (right ? question.points : 0),
    0
  );
  const waits = counted.length < marked.length;
  const percent = most ? Math.floor((got / most) * 100) : 100;
  const passed = mark === undefined || got * 100 >= mark * most;
  const open =
    shows === 'after_sending' ||
    (shows === 'after_passing' && passed && !waits);
  return (
    <form
      noValidate
      className="flex min-w-0 flex-col gap-5"
      data-quiz-preview={sent ? 'sent' : 'open'}
      onSubmit={(event) => {
        event.preventDefault();
        setSent(true);
        requestAnimationFrame(() => result.current?.focus());
      }}
    >
      {questions.length ? null : <p className="m-0">{WORDS.preview.empty}</p>}
      {unfinished ? (
        <p className="text-lv-text-2 m-0">
          {WORDS.preview.leftOut(unfinished)}
        </p>
      ) : null}
      {sent ? (
        <p
          ref={result}
          tabIndex={-1}
          role="status"
          data-quiz-score
          className="bg-lv-surface-2 rounded-app-lg m-0 p-3 font-semibold"
        >
          {waits
            ? WORDS.preview.waits
            : mark === undefined
              ? WORDS.preview.score(percent)
              : passed
                ? WORDS.preview.passed(percent)
                : WORDS.preview.failed(percent, mark)}
          {open ? null : ` ${WORDS.preview.hidden}`}
        </p>
      ) : null}
      {marked.map(({ question, right }, i) => (
        <section
          key={question.id}
          className="border-lv-line flex min-w-0 flex-col gap-3 border-t pt-4"
        >
          <AnswerField
            question={question}
            n={i + 1}
            answer={answers[question.id]}
            locked={sent}
            onAnswer={(answer) =>
              setAnswers((was) => ({ ...was, [question.id]: answer }))
            }
          />
          {question.hint && !sent ? (
            <details>
              <summary className="cursor-pointer">{WORDS.preview.hint}</summary>
              <p className="m-0 mt-1">{question.hint}</p>
            </details>
          ) : null}
          {sent ? (
            <div data-mark={String(right)} className="flex flex-col gap-1">
              <p className="m-0 font-semibold">
                {right === null
                  ? WORDS.preview.hand
                  : right
                    ? WORDS.preview.right
                    : WORDS.preview.wrong}
              </p>
              {open && right === false ? (
                <p className="m-0">
                  {WORDS.preview.answer(rightWords(question))}
                </p>
              ) : null}
              {open && question.explanation ? (
                <p className="m-0">{question.explanation}</p>
              ) : null}
            </div>
          ) : null}
        </section>
      ))}
      <DialogActions>
        <Button type="button" onClick={onClose}>
          {WORDS.preview.back}
        </Button>
        {questions.length === 0 ? null : sent ? (
          <Button type="button" look="primary" onClick={onAgain}>
            {WORDS.preview.again}
          </Button>
        ) : (
          <Button type="submit" look="primary">
            {WORDS.preview.send}
          </Button>
        )}
      </DialogActions>
    </form>
  );
}

function rightWords({ type, right, options = [] }: Question): string {
  const named = (id: unknown) => options.find((one) => one.id === id)?.text;
  switch (type) {
    case 'one_answer':
      return named(right) ?? '';
    case 'several_answers':
      return ((right as string[] | undefined) ?? []).map(named).join(', ');
    case 'true_false':
      return right ? WORDS.isTrue : WORDS.isFalse;
    case 'short_text':
      return ((right as string[] | undefined) ?? [])[0] ?? '';
    case 'number': {
      const number = right as { value: number; within: number } | undefined;
      return number ? String(number.value) : '';
    }
    default:
      return '';
  }
}

function AnswerField({
  question,
  n,
  answer,
  locked,
  onAnswer,
}: {
  question: Question;
  n: number;
  answer: Answer | undefined;
  locked: boolean;
  onAnswer: (answer: Answer) => void;
}) {
  const name = useId();
  const title = (
    <>
      <span className="text-lv-text-2 text-app-small block">
        {WORDS.question(n)}
      </span>
      <span className="font-semibold whitespace-pre-wrap" dir="auto">
        {question.text}
      </span>
    </>
  );
  const picture = question.picture ? (
    <FilePicture media={question.picture} alt="" />
  ) : null;
  const { type } = question;
  if (type === 'short_text' || type === 'number' || type === 'long_text') {
    const props = {
      label: WORDS.preview.yours,
      value: String(answer ?? ''),
      disabled: locked,
      dir: 'auto' as const,
    };
    return (
      <div
        className="flex min-w-0 flex-col gap-3"
        role="group"
        aria-labelledby={name}
      >
        <p id={name} className="m-0">
          {title}
        </p>
        {picture}
        {type === 'long_text' ? (
          <TextArea
            {...props}
            onChange={(event) => onAnswer(event.target.value)}
          />
        ) : (
          <TextField
            {...props}
            inputMode={type === 'number' ? 'decimal' : undefined}
            onChange={(event) => onAnswer(event.target.value)}
          />
        )}
      </div>
    );
  }
  const several = type === 'several_answers';
  const given = Array.isArray(answer) ? answer : [];
  const choices =
    type === 'true_false'
      ? [
          { id: true, text: WORDS.isTrue, picture: undefined },
          { id: false, text: WORDS.isFalse, picture: undefined },
        ]
      : (question.options ?? []);
  return (
    <fieldset
      disabled={locked}
      className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0"
    >
      <legend className="mb-2 p-0">{title}</legend>
      {picture}
      {choices.map((one) => (
        <div key={String(one.id)} className="flex min-w-0 flex-col gap-1">
          {several ? (
            <Checkbox
              label={one.text}
              checked={given.includes(one.id as string)}
              onChange={(event) =>
                onAnswer(
                  event.target.checked
                    ? [...given, one.id as string]
                    : given.filter((other) => other !== one.id)
                )
              }
            />
          ) : (
            <Radio
              name={name}
              label={one.text}
              checked={answer === one.id}
              onChange={() => onAnswer(one.id)}
            />
          )}
          {one.picture ? (
            <FilePicture media={one.picture} alt="" className="ms-6 max-h-28" />
          ) : null}
        </div>
      ))}
    </fieldset>
  );
}
