'use client';

import { useMemo, useSyncExternalStore } from 'react';
import { Banner } from '@/components/app-ui/banner';
import { Radio } from '@/components/app-ui/choice';
import { SelectField, TextArea, TextField } from '@/components/app-ui/field';
import { languagesWith, zonesWith } from '@/lib/courses/builder/languages';
import { problemAt } from '@/lib/courses/builder/problems';
import type { Details } from '@/lib/courses/builder/actions';
import { type Problem, SUBJECTS_TO_CHECK } from '@/lib/courses/words';
import { COURSE_WORDS } from '@/lib/courses-copy';

const WORDS = COURSE_WORDS.create;

export type Basics = Omit<
  Details,
  'facts' | 'rules' | 'subject' | 'purpose' | 'teachingKind'
> & { subject: string; purpose: string; teachingKind: string };

interface Props {
  value: Basics;
  onChange: (value: Basics) => void;
  problems?: readonly Problem[];
  disabled?: boolean;
}

const noChanges = () => () => {};
/** Where this browser is, once it draws; null on the server. */
export const useOwnZone = () =>
  useSyncExternalStore(
    noChanges,
    () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
    () => null
  );

const entries = <Name extends string>(words: Record<Name, string>) =>
  Object.entries(words) as [Name, string][];

/** One question with a few answers, all of them in view. */
export function Choice<Name extends string>({
  legend,
  name,
  words,
  value,
  onChange,
  hint,
  error,
  disabled,
}: {
  legend: string;
  name: string;
  words: Record<Name, string>;
  value: string;
  onChange: (value: Name) => void;
  hint?: string;
  error?: string;
  disabled?: boolean;
}) {
  return (
    <fieldset
      disabled={disabled}
      data-choice={name}
      aria-describedby={error ? `${name}-error` : undefined}
      className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0"
    >
      <legend className="text-app-label text-lv-text mb-1.5 p-0 font-semibold">
        {legend}
      </legend>
      {entries(words).map(([key, label]) => (
        <Radio
          key={key}
          name={name}
          value={key}
          label={label}
          checked={value === key}
          onChange={() => onChange(key)}
        />
      ))}
      {hint ? (
        <p className="text-lv-text-3 text-app-small m-0">{hint}</p>
      ) : null}
      {error ? (
        <p
          id={`${name}-error`}
          role="alert"
          className="text-lv-danger text-app-small m-0"
        >
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}

/** What a course is called, teaches and is about: New course and Details. */
export function AboutFields({ value, onChange, problems, disabled }: Props) {
  const set = (patch: Partial<Basics>) => onChange({ ...value, ...patch });
  return (
    <>
      <TextField
        label={WORDS.name}
        hint={WORDS.nameHint}
        value={value.title}
        maxLength={100}
        disabled={disabled}
        error={problemAt(problems, 'title')}
        onChange={(event) => set({ title: event.target.value })}
        data-course-title
      />
      <TextArea
        label={WORDS.summary}
        hint={WORDS.summaryHint}
        optional
        rows={2}
        value={value.summary ?? ''}
        maxLength={200}
        disabled={disabled}
        error={problemAt(problems, 'summary')}
        onChange={(event) => set({ summary: event.target.value })}
        data-course-summary
      />
      <SelectField
        label={WORDS.subject}
        value={value.subject}
        disabled={disabled}
        error={problemAt(problems, 'subject')}
        onChange={(event) => set({ subject: event.target.value })}
        data-course-subject
      >
        {value.subject ? null : <option value="">{WORDS.pick}</option>}
        {entries(COURSE_WORDS.subjects).map(([key, label]) => (
          <option key={key} value={key}>
            {label}
          </option>
        ))}
      </SelectField>
      {SUBJECTS_TO_CHECK.includes(value.subject) ? (
        <div role="status" data-closed-subject>
          <Banner tone="info" title={WORDS.closed.title}>
            {WORDS.closed.body}
          </Banner>
        </div>
      ) : null}
    </>
  );
}

/** What it's for and how it's taught: tax and country rules hang on these. */
export function TeachingFields({ value, onChange, problems, disabled }: Props) {
  const set = (patch: Partial<Basics>) => onChange({ ...value, ...patch });
  return (
    <>
      <Choice
        legend={WORDS.purpose}
        name="purpose"
        words={COURSE_WORDS.purposes}
        value={value.purpose}
        disabled={disabled}
        error={problemAt(problems, 'purpose')}
        onChange={(purpose) => set({ purpose })}
      />
      <Choice
        legend={WORDS.kind}
        name="teachingKind"
        words={COURSE_WORDS.kinds}
        hint={COURSE_WORDS.kindsLater}
        value={value.teachingKind}
        disabled={disabled}
        error={problemAt(problems, 'teachingKind')}
        onChange={(teachingKind) => set({ teachingKind })}
      />
      <Choice
        legend={WORDS.contact}
        name="teacherContact"
        words={COURSE_WORDS.contacts}
        value={value.teacherContact}
        disabled={disabled}
        error={problemAt(problems, 'teacherContact')}
        onChange={(teacherContact) => set({ teacherContact })}
      />
    </>
  );
}

/** Filled in beforehand: language, time zone and age. */
export function PlaceFields({ value, onChange, problems, disabled }: Props) {
  const set = (patch: Partial<Basics>) => onChange({ ...value, ...patch });
  const zones = useMemo(() => zonesWith(value.timezone), [value.timezone]);
  const age = (name: 'ageFrom' | 'ageTo', label: string) => (
    <TextField
      label={label}
      optional
      type="number"
      inputMode="numeric"
      min={0}
      max={120}
      value={value[name] ?? ''}
      disabled={disabled}
      error={problemAt(problems, name)}
      onChange={(event) =>
        set({
          [name]: event.target.value === '' ? null : Number(event.target.value),
        })
      }
      className="w-32"
    />
  );
  return (
    <>
      <SelectField
        label={WORDS.language}
        value={value.language}
        disabled={disabled}
        error={problemAt(problems, 'language')}
        onChange={(event) => set({ language: event.target.value })}
        data-course-language
      >
        {languagesWith(value.language).map(({ tag, name }) => (
          <option key={tag} value={tag}>
            {name}
          </option>
        ))}
      </SelectField>
      <SelectField
        label={WORDS.timezone}
        hint={WORDS.timezoneHint}
        value={value.timezone}
        disabled={disabled}
        error={problemAt(problems, 'timezone')}
        onChange={(event) => set({ timezone: event.target.value })}
        data-course-zone
      >
        {zones.map(({ zone, name }) => (
          <option key={zone} value={zone}>
            {name}
          </option>
        ))}
      </SelectField>
      <Choice
        legend={WORDS.age}
        name="learnerAge"
        words={COURSE_WORDS.ages}
        hint={
          value.learnerAge === 'under_13_with_parent'
            ? WORDS.childNote
            : undefined
        }
        value={value.learnerAge}
        disabled={disabled}
        error={problemAt(problems, 'learnerAge')}
        onChange={(learnerAge) => set({ learnerAge })}
      />
      <div className="flex flex-col gap-1.5">
        <div className="flex flex-wrap gap-4">
          {age('ageFrom', WORDS.ageFrom)}
          {age('ageTo', WORDS.ageTo)}
        </div>
        <p className="text-lv-text-3 text-app-small m-0">{WORDS.agesHint}</p>
      </div>
    </>
  );
}
