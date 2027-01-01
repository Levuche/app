'use client';

import { cn } from '@levuche/kit';
import { useId, useRef, useState } from 'react';
import { ChevronDownIcon, CloseIcon, PlusIcon } from '@/components/app-icons';
import { Button } from '@/components/app-ui/button';
import { Radio } from '@/components/app-ui/choice';
import {
  fieldBox,
  SelectField,
  TextArea,
  TextField,
} from '@/components/app-ui/field';
import { IconButton } from '@/components/icon-button';
import {
  asKind,
  checkQuestion,
  pictureSpot,
} from '@/lib/courses/builder/lesson';
import { problemAt } from '@/lib/courses/builder/problems';
import { newId } from '@/lib/courses/ids';
import { questionTrouble } from '@/lib/courses/marking';
import type {
  Option,
  Problem,
  Question,
  QuestionKind,
} from '@/lib/courses/words';
import { COURSE_WORDS } from '@/lib/courses-copy';
import { LinesField } from '../details-lists';
import { FileBox, FilePicture } from './file-box';
import { useLessonPlace } from './lesson-context';

const WORDS = COURSE_WORDS.quiz;
const KINDS = Object.keys(WORDS.kinds) as QuestionKind[];
const OPTIONS_MAX = 20;
type Numbers = { value: number; within: number };

/**
 * One question: how it's answered, its words, what is right, and, folded
 * away, its hint, explanation and points. `checkOnly`: inside a lesson, where
 * nothing is counted.
 */
export function QuestionForm({
  question,
  onChange,
  problems,
  checkOnly,
  autoFocus,
}: {
  question: Question;
  onChange: (question: Question) => void;
  problems: readonly Problem[] | undefined;
  checkOnly?: boolean;
  autoFocus?: boolean;
}) {
  const { canEdit } = useLessonPlace();
  const id = useId();
  const disabled = !canEdit;
  const [extras, setExtras] = useState(
    Boolean(question.hint || question.explanation)
  );
  const set = (patch: Partial<Question>) => onChange({ ...question, ...patch });
  const { type } = question;
  const read = checkQuestion(question);
  const trouble = read.state === 'ready' ? questionTrouble(read.value) : null;
  return (
    <div
      data-question={type}
      data-question-trouble={trouble ?? undefined}
      className="flex min-w-0 flex-col gap-4"
    >
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_14rem]">
        <TextArea
          label={WORDS.text}
          value={question.text}
          rows={2}
          maxLength={5000}
          dir="auto"
          autoFocus={autoFocus}
          disabled={disabled}
          error={problemAt(problems, 'text')}
          onChange={(event) => set({ text: event.target.value })}
        />
        <SelectField
          label={WORDS.kind}
          value={type}
          disabled={disabled}
          onChange={(event) =>
            onChange(asKind(question, event.target.value as QuestionKind))
          }
        >
          {KINDS.map((kind) => (
            <option key={kind} value={kind}>
              {WORDS.kinds[kind]}
            </option>
          ))}
        </SelectField>
      </div>
      {extras || question.picture ? (
        <Picture
          spot={pictureSpot(question.id)}
          media={question.picture}
          onRemove={() => set({ picture: undefined })}
        />
      ) : null}
      <RightAnswer
        question={question}
        pictures={extras}
        onChange={onChange}
        problems={problems}
        disabled={disabled}
      />
      {trouble ? (
        <p
          id={`${id}-trouble`}
          role="status"
          className="text-lv-danger m-0 font-semibold"
        >
          {WORDS.trouble[trouble]}
        </p>
      ) : null}
      <div className="flex min-w-0 flex-col gap-3">
        <span>
          <button
            type="button"
            aria-expanded={extras}
            aria-controls={`${id}-extras`}
            onClick={() => setExtras(!extras)}
            className="text-lv-text-2 hover:text-lv-text rounded-app-sm focus-visible:outline-lv-focus inline-flex min-h-8 cursor-pointer items-center gap-1 border-0 bg-transparent p-0 font-semibold focus-visible:outline-2 pointer-coarse:min-h-11"
          >
            <ChevronDownIcon
              size={16}
              className={cn(
                'transition-transform motion-reduce:transition-none',
                !extras && '-rotate-90 rtl:rotate-90'
              )}
            />
            {checkOnly ? WORDS.extrasCheck : WORDS.extras}
          </button>
        </span>
        <div
          id={`${id}-extras`}
          hidden={!extras}
          className={cn('min-w-0 flex-col gap-3', extras && 'flex')}
        >
          <TextField
            label={WORDS.hint}
            hint={WORDS.hintHint}
            optional
            value={question.hint ?? ''}
            maxLength={500}
            dir="auto"
            disabled={disabled}
            onChange={(event) => set({ hint: event.target.value })}
          />
          <TextArea
            label={WORDS.explanation}
            hint={checkOnly ? undefined : WORDS.explanationHint}
            optional
            value={question.explanation ?? ''}
            rows={2}
            maxLength={2000}
            dir="auto"
            disabled={disabled}
            onChange={(event) => set({ explanation: event.target.value })}
          />
          {checkOnly ? null : (
            <NumberField
              label={WORDS.points}
              value={question.points}
              min={0}
              max={1000}
              whole
              disabled={disabled}
              error={problemAt(problems, 'points')}
              onChange={(points) => set({ points: points ?? NaN })}
            />
          )}
        </div>
      </div>
    </div>
  );
}

/** A number as it's typed: an empty box is NaN, and isn't saved. */
export function NumberField({
  label,
  hint,
  value,
  onChange,
  min,
  max,
  whole,
  optional,
  error,
  disabled,
}: {
  label: string;
  hint?: string;
  value: number | undefined;
  onChange: (value: number | undefined) => void;
  min?: number;
  max?: number;
  whole?: boolean;
  optional?: boolean;
  error?: string;
  disabled?: boolean;
}) {
  return (
    <TextField
      label={label}
      hint={hint}
      optional={optional}
      type="number"
      inputMode={whole ? 'numeric' : 'decimal'}
      step={whole ? 1 : 'any'}
      min={min}
      max={max}
      value={value === undefined || Number.isNaN(value) ? '' : value}
      disabled={disabled}
      error={error}
      onChange={(event) =>
        onChange(
          event.target.value === '' ? undefined : Number(event.target.value)
        )
      }
      className="max-w-60"
    />
  );
}

/** A question's or an answer's picture, out of the way until it's wanted. */
function Picture({
  spot,
  media,
  label,
  onRemove,
}: {
  spot: string;
  media: string | undefined;
  label?: string;
  onRemove: () => void;
}) {
  const { canEdit } = useLessonPlace();
  if (!media && !canEdit) return null;
  return (
    <div className="flex min-w-0 flex-wrap items-end gap-2">
      {media ? <FilePicture media={media} alt="" className="max-h-28" /> : null}
      <FileBox
        block={spot}
        kind="picture"
        media={media}
        small
        label={label ?? WORDS.picture}
      />
      {media && canEdit ? (
        <Button size="sm" look="ghost" onClick={onRemove}>
          {WORDS.pictureGone}
        </Button>
      ) : null}
    </div>
  );
}

function RightAnswer({
  question,
  pictures,
  onChange,
  problems,
  disabled,
}: {
  question: Question;
  /** Shows where a picture goes, also where there's none yet. */
  pictures: boolean;
  onChange: (question: Question) => void;
  problems: readonly Problem[] | undefined;
  disabled: boolean;
}) {
  const id = useId();
  const set = (right: Question['right']) => onChange({ ...question, right });
  switch (question.type) {
    case 'one_answer':
    case 'several_answers':
      return (
        <Options
          question={question}
          pictures={pictures}
          onChange={onChange}
          problems={problems}
          disabled={disabled}
        />
      );
    case 'true_false':
      return (
        <fieldset
          disabled={disabled}
          className="m-0 flex min-w-0 flex-wrap gap-x-6 gap-y-2 border-0 p-0"
        >
          <legend className="text-app-label mb-1 p-0 font-semibold">
            {WORDS.whichRight}
          </legend>
          {[true, false].map((one) => (
            <Radio
              key={String(one)}
              name={id}
              label={one ? WORDS.isTrue : WORDS.isFalse}
              checked={question.right === one}
              onChange={() => set(one)}
            />
          ))}
        </fieldset>
      );
    case 'short_text':
      return (
        <LinesField
          label={WORDS.accepted}
          hint={WORDS.acceptedHint}
          name="right"
          most={20}
          long={200}
          value={(question.right as string[] | undefined) ?? ['']}
          onChange={set}
          problems={problems}
          disabled={disabled}
        />
      );
    case 'number': {
      const now = (question.right as Partial<Numbers> | undefined) ?? {};
      const change = (patch: Partial<Numbers>) =>
        set({ value: NaN, within: 0, ...now, ...patch });
      return (
        <div className="grid gap-3 sm:grid-cols-2">
          <NumberField
            label={WORDS.number}
            value={now.value}
            disabled={disabled}
            error={problemAt(problems, 'right')}
            onChange={(value) => change({ value: value ?? NaN })}
          />
          <NumberField
            label={WORDS.within}
            hint={WORDS.withinHint}
            value={now.within ?? 0}
            min={0}
            disabled={disabled}
            onChange={(within) => change({ within: within ?? NaN })}
          />
        </div>
      );
    }
    case 'long_text':
      return <p className="text-lv-text-2 m-0">{WORDS.long}</p>;
  }
}

function Options({
  question,
  pictures,
  onChange,
  problems,
  disabled,
}: {
  question: Question;
  /** Shows where a picture goes, also where there's none yet. */
  pictures: boolean;
  onChange: (question: Question) => void;
  problems: readonly Problem[] | undefined;
  disabled: boolean;
}) {
  const id = useId();
  const list = useRef<HTMLUListElement>(null);
  const one = question.type === 'one_answer';
  const options = question.options ?? [];
  const right = one
    ? [question.right as string | undefined]
    : ((question.right as string[] | undefined) ?? []);
  const change = (next: Option[]) => onChange({ ...question, options: next });
  const tick = (option: string, on: boolean) =>
    onChange({
      ...question,
      right: one
        ? option
        : options
            .map((other) => other.id)
            .filter((other) => (other === option ? on : right.includes(other))),
    });
  const add = () => {
    change([...options, { id: newId(), text: '' }]);
    requestAnimationFrame(() =>
      list.current
        ?.querySelectorAll<HTMLElement>('[data-option-text]')
        [options.length]?.focus()
    );
  };
  // Lines with nothing in them aren't sent, so the checker counts without.
  const sent = options.filter((other) => other.text.trim() || other.picture);
  return (
    <div
      role="group"
      aria-labelledby={`${id}-label`}
      className="flex min-w-0 flex-col gap-2"
    >
      <p
        id={`${id}-label`}
        className="text-app-label text-lv-text m-0 font-semibold"
      >
        {WORDS.options}{' '}
        <span className="text-lv-text-2 font-normal">
          {one ? WORDS.rightOne : WORDS.rightSeveral}
        </span>
      </p>
      <ul ref={list} className="m-0 flex list-none flex-col gap-2 p-0">
        {options.map((option, i) => {
          const wrong = problemAt(
            problems,
            `options.${sent.indexOf(option)}.text`
          );
          return (
            <li key={option.id} className="flex min-w-0 flex-col gap-2">
              <span className="flex min-w-0 items-center gap-2">
                <input
                  type={one ? 'radio' : 'checkbox'}
                  name={`${id}-right`}
                  aria-label={WORDS.right(i + 1)}
                  checked={right.includes(option.id)}
                  disabled={disabled}
                  onChange={(event) => tick(option.id, event.target.checked)}
                  className="accent-lv-primary m-0 size-5 shrink-0 pointer-coarse:size-6"
                />
                <input
                  data-option-text
                  aria-label={WORDS.option(i + 1)}
                  aria-invalid={wrong ? true : undefined}
                  aria-describedby={wrong ? `${id}-${i}` : undefined}
                  value={option.text}
                  maxLength={500}
                  dir="auto"
                  disabled={disabled}
                  onChange={(event) =>
                    change(
                      options.map((other) =>
                        other.id === option.id
                          ? { ...other, text: event.target.value }
                          : other
                      )
                    )
                  }
                  onKeyDown={(event) => {
                    if (event.key !== 'Enter' || event.nativeEvent.isComposing)
                      return;
                    event.preventDefault();
                    if (
                      i === options.length - 1 &&
                      option.text.trim() &&
                      options.length < OPTIONS_MAX
                    )
                      add();
                    else
                      list.current
                        ?.querySelectorAll<HTMLElement>('[data-option-text]')
                        [i + 1]?.focus();
                  }}
                  className={cn(fieldBox, 'min-w-0 flex-1')}
                />
                <IconButton
                  label={WORDS.removeOption(i + 1)}
                  icon={<CloseIcon size={16} />}
                  disabled={disabled || options.length === 1}
                  onClick={() =>
                    onChange({
                      ...question,
                      options: options.filter((other) => other !== option),
                      right: one
                        ? question.right === option.id
                          ? undefined
                          : question.right
                        : (right as string[]).filter(
                            (other) => other !== option.id
                          ),
                    })
                  }
                />
              </span>
              {wrong ? (
                <span
                  id={`${id}-${i}`}
                  className="text-lv-danger text-app-small"
                >
                  {wrong} {COURSE_WORDS.notSaved}
                </span>
              ) : null}
              {option.picture || (pictures && option.text.trim()) ? (
                <div className="ms-7">
                  <Picture
                    spot={pictureSpot(question.id, option.id)}
                    media={option.picture}
                    label={WORDS.pictureOf(i + 1)}
                    onRemove={() =>
                      change(
                        options.map((other) =>
                          other.id === option.id
                            ? { ...other, picture: undefined }
                            : other
                        )
                      )
                    }
                  />
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
      {disabled || options.length >= OPTIONS_MAX ? null : (
        <span>
          <Button size="sm" onClick={add}>
            <PlusIcon size={16} />
            {WORDS.addOption}
          </Button>
        </span>
      )}
    </div>
  );
}
