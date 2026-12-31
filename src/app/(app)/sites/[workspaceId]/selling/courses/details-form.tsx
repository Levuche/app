'use client';

import type { ReactNode } from 'react';
import { CloseIcon } from '@/components/app-icons';
import { Checkbox } from '@/components/app-ui/choice';
import { SelectField, TextArea, TextField } from '@/components/app-ui/field';
import { Tip } from '@/components/app-ui/tooltip';
import type { Details } from '@/lib/courses/builder/actions';
import type { DetailFields, DetailName } from '@/lib/courses/builder/details';
import {
  COURSE_LANGUAGES,
  languageName,
} from '@/lib/courses/builder/languages';
import { problemAt } from '@/lib/courses/builder/problems';
import { LEVELS } from '@/lib/courses/words';
import { COURSE_WORDS } from '@/lib/courses-copy';
import {
  AboutFields,
  type Basics,
  PlaceFields,
  TeachingFields,
} from './basics';
import {
  ApprovalsField,
  ClaimsField,
  LinesField,
  MaterialsField,
  TeachersField,
} from './details-lists';
import { SaveNotes } from './save-notes';
import { useDetails } from './use-details';

const WORDS = COURSE_WORDS.details;

/** What a field is called on this screen, for "someone else changed…". */
const NAMES: Partial<Record<DetailName, string>> = {
  title: COURSE_WORDS.create.name,
  summary: COURSE_WORDS.create.summary,
  subject: COURSE_WORDS.create.subject,
  purpose: COURSE_WORDS.create.purpose,
  teachingKind: COURSE_WORDS.create.kind,
  teacherContact: COURSE_WORDS.create.contact,
  language: COURSE_WORDS.create.language,
  timezone: COURSE_WORDS.create.timezone,
  learnerAge: COURSE_WORDS.create.age,
  ageFrom: COURSE_WORDS.create.ageFrom,
  ageTo: COURSE_WORDS.create.ageTo,
  'facts.outcomes': WORDS.outcomes,
  'facts.level': WORDS.level,
  'facts.who_for': WORDS.whoFor,
  'facts.not_for': WORDS.notFor,
  'facts.prerequisites': WORDS.needed,
  'facts.hours': WORDS.hours,
  'facts.materials': WORDS.materials,
  'facts.software_versions': WORDS.versions,
  'facts.spoken_languages': WORDS.spoken,
  'facts.teachers': WORDS.parts.teachers,
  'facts.claims': WORDS.claims,
  'facts.approvals': WORDS.approvals,
  'facts.notices': WORDS.notices,
  'facts.related_courses': WORDS.related,
  'rules.finish': COURSE_WORDS.finish.title,
  'rules.completion': COURSE_WORDS.finish.lesson,
  'rules.names': COURSE_WORDS.outline.levels.open,
};
export const fieldNames = (names: readonly DetailName[]): string[] =>
  names.map((name) => NAMES[name] ?? COURSE_WORDS.tabs.details);

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="border-lv-line m-0 flex min-w-0 flex-col gap-5 border-0 border-t p-0 pt-5 first-of-type:border-t-0 first-of-type:pt-0">
      <legend className="float-start w-full p-0">
        <span className="text-lead block pb-1 font-semibold">{title}</span>
      </legend>
      {children}
    </fieldset>
  );
}

/**
 * All that buyers read about a course before they pay, each answer saved by
 * itself a moment after it's typed.
 */
export function DetailsForm({
  workspaceId,
  courseId,
  details,
  others,
  canEdit,
}: {
  workspaceId: string;
  courseId: string;
  details: Details;
  /** The page's other courses, to name beside this one. */
  others: { id: string; title: string }[];
  canEdit: boolean;
}) {
  const form = useDetails({ workspaceId, courseId, details });
  const { typed, set, problems } = form;
  const disabled = !canEdit;
  const all = Object.values(problems).flat();
  /** Undefined takes an answer away. */
  const text = (
    name:
      | 'facts.who_for'
      | 'facts.not_for'
      | 'facts.hours'
      | 'facts.software_versions',
    label: string,
    hint: string | undefined,
    most: number,
    rows: number
  ) => {
    const shared = {
      label,
      hint,
      optional: true,
      value: typed[name] ?? '',
      maxLength: most,
      disabled,
      error: problemAt(problems[name], name.slice('facts.'.length)),
      onChange: (event: { target: { value: string } }) =>
        set({ [name]: event.target.value || undefined }),
    };
    return rows > 1 ? (
      <TextArea {...shared} rows={rows} />
    ) : (
      <TextField {...shared} />
    );
  };
  const basics = {
    value: typed as unknown as Basics,
    onChange: (next: Basics) => set(next as unknown as Partial<DetailFields>),
    problems: all,
    disabled,
  };
  const spoken = typed['facts.spoken_languages'] ?? [];
  const related = typed['facts.related_courses'] ?? [];
  return (
    <div
      data-details
      data-save={form.state}
      className="max-w-app-form flex min-w-0 flex-col gap-6"
    >
      {canEdit ? (
        <SaveNotes
          state={form.state}
          message={form.message}
          clash={form.clash && fieldNames(form.clash.names)}
          onAgain={form.again}
          onChoose={form.choose}
        />
      ) : null}
      <Part title={WORDS.parts.basics}>
        <AboutFields {...basics} />
        <TeachingFields {...basics} />
        <PlaceFields {...basics} />
      </Part>
      <Part title={WORDS.parts.buyers}>
        <LinesField
          name="outcomes"
          label={WORDS.outcomes}
          hint={WORDS.outcomesHint}
          example={WORDS.outcomeExample}
          most={8}
          long={200}
          value={typed['facts.outcomes'] ?? []}
          problems={problems['facts.outcomes']}
          disabled={disabled}
          onChange={(value) => set({ 'facts.outcomes': value })}
        />
        <SelectField
          label={WORDS.level}
          value={typed['facts.level'] ?? ''}
          disabled={disabled}
          onChange={(event) =>
            set({
              'facts.level': (event.target.value ||
                undefined) as DetailFields['facts.level'],
            })
          }
        >
          <option value="">{WORDS.noLevel}</option>
          {LEVELS.map((level) => (
            <option key={level} value={level}>
              {WORDS.levels[level]}
            </option>
          ))}
        </SelectField>
        {text('facts.who_for', WORDS.whoFor, undefined, 1000, 3)}
        {text('facts.not_for', WORDS.notFor, WORDS.notForHint, 1000, 2)}
        {text('facts.hours', WORDS.hours, WORDS.hoursHint, 100, 1)}
        <div className="flex min-w-0 flex-col gap-2">
          <SelectField
            label={WORDS.spoken}
            hint={WORDS.spokenHint}
            optional
            value=""
            disabled={disabled || spoken.length >= 20}
            onChange={(event) =>
              set({ 'facts.spoken_languages': [...spoken, event.target.value] })
            }
          >
            <option value="">{WORDS.addLanguage}</option>
            {COURSE_LANGUAGES.filter((one) => !spoken.includes(one.tag)).map(
              ({ tag, name }) => (
                <option key={tag} value={tag}>
                  {name}
                </option>
              )
            )}
          </SelectField>
          <Picked
            values={spoken}
            nameOf={languageName}
            remove={WORDS.removeLanguage}
            disabled={disabled}
            onChange={(value) => set({ 'facts.spoken_languages': value })}
          />
        </div>
      </Part>
      <Part title={WORDS.parts.materials}>
        <LinesField
          name="prerequisites"
          label={WORDS.needed}
          most={20}
          long={200}
          value={typed['facts.prerequisites'] ?? []}
          problems={problems['facts.prerequisites']}
          disabled={disabled}
          onChange={(value) => set({ 'facts.prerequisites': value })}
        />
        <MaterialsField
          value={typed['facts.materials'] ?? []}
          problems={problems['facts.materials']}
          disabled={disabled}
          onChange={(value) => set({ 'facts.materials': value })}
        />
        {text(
          'facts.software_versions',
          WORDS.versions,
          WORDS.versionsHint,
          300,
          1
        )}
      </Part>
      <Part title={WORDS.parts.teachers}>
        <TeachersField
          workspaceId={workspaceId}
          value={typed['facts.teachers'] ?? []}
          problems={problems['facts.teachers']}
          disabled={disabled}
          onChange={(value) => set({ 'facts.teachers': value })}
        />
      </Part>
      <Part title={WORDS.parts.trust}>
        <ClaimsField
          value={typed['facts.claims'] ?? []}
          problems={problems['facts.claims']}
          disabled={disabled}
          onChange={(value) => set({ 'facts.claims': value })}
        />
        <ApprovalsField
          value={typed['facts.approvals'] ?? []}
          problems={problems['facts.approvals']}
          disabled={disabled}
          onChange={(value) => set({ 'facts.approvals': value })}
        />
        <LinesField
          name="notices"
          label={WORDS.notices}
          hint={WORDS.noticesHint}
          most={10}
          long={500}
          value={typed['facts.notices'] ?? []}
          problems={problems['facts.notices']}
          disabled={disabled}
          onChange={(value) => set({ 'facts.notices': value })}
        />
        <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
          <legend className="text-app-label mb-1.5 p-0 font-semibold">
            {WORDS.related}
          </legend>
          {others.length ? (
            others.map((one) => (
              <Checkbox
                key={one.id}
                label={one.title}
                checked={related.includes(one.id)}
                disabled={
                  disabled ||
                  (related.length >= 20 && !related.includes(one.id))
                }
                onChange={(event) =>
                  set({
                    'facts.related_courses': event.target.checked
                      ? [...related, one.id]
                      : related.filter((id) => id !== one.id),
                  })
                }
              />
            ))
          ) : (
            <p className="text-lv-text-2 m-0">{WORDS.relatedNone}</p>
          )}
        </fieldset>
      </Part>
      <p className="text-lv-text-2 m-0">{WORDS.live}</p>
    </div>
  );
}

/** What was picked from a list, each to be taken out again. */
export function Picked({
  values,
  nameOf,
  remove,
  onChange,
  disabled,
}: {
  values: readonly string[];
  nameOf: (value: string) => string;
  remove: (name: string) => string;
  onChange: (values: string[]) => void;
  disabled?: boolean;
}) {
  if (!values.length) return null;
  return (
    <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
      {values.map((value) => (
        <li
          key={value}
          className="bg-lv-surface-2 rounded-app-md inline-flex min-h-8 min-w-0 items-center gap-1 ps-3 pe-1"
        >
          <span className="min-w-0 break-words">{nameOf(value)}</span>
          <Tip>
            <button
              type="button"
              disabled={disabled}
              aria-label={remove(nameOf(value))}
              onClick={() => onChange(values.filter((one) => one !== value))}
              className="text-lv-text-2 hover:text-lv-text rounded-app-sm focus-visible:outline-lv-focus flex size-7 shrink-0 cursor-pointer items-center justify-center border-0 bg-transparent p-0 focus-visible:outline-2 pointer-coarse:size-11"
            >
              <CloseIcon size={14} />
            </button>
          </Tip>
        </li>
      ))}
    </ul>
  );
}
