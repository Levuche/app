'use client';

import { type ReactNode, useId, useRef, useState } from 'react';
import { CloseIcon, PlusIcon } from '@/components/app-icons';
import { Avatar } from '@/components/app-ui/list-row';
import { Button } from '@/components/app-ui/button';
import { Checkbox } from '@/components/app-ui/choice';
import {
  fieldBox,
  SelectField,
  TextArea,
  TextField,
} from '@/components/app-ui/field';
import { IconButton } from '@/components/icon-button';
import { cn } from '@levuche/kit';
import { problemAt, problemIn } from '@/lib/courses/builder/problems';
import type { Facts, Problem } from '@/lib/courses/words';
import { COURSE_WORDS } from '@/lib/courses-copy';
import { pictureUploader } from '../../edit/picture-uploader';
import { FileButton } from './bring-lessons';

const WORDS = COURSE_WORDS.details;

interface Of<Value> {
  value: Value;
  onChange: (value: Value) => void;
  problems?: readonly Problem[];
  disabled?: boolean;
}

/** A question answered with short lines, one box each. */
export function LinesField({
  label,
  hint,
  name,
  most,
  long,
  example,
  value,
  onChange,
  problems,
  disabled,
}: Of<string[]> & {
  label: string;
  hint?: string;
  /** The fact's own name, as its problems are named. */
  name: string;
  most: number;
  long: number;
  example?: string;
}) {
  const id = useId();
  const list = useRef<HTMLUListElement>(null);
  const focus = (at: number) =>
    requestAnimationFrame(() =>
      list.current?.querySelectorAll<HTMLElement>('input')[at]?.focus()
    );
  const add = () => {
    onChange([...value, '']);
    focus(value.length);
  };
  return (
    <div
      role="group"
      aria-labelledby={`${id}-label`}
      data-lines={name}
      className="flex min-w-0 flex-col gap-2"
    >
      <div>
        <p
          id={`${id}-label`}
          className="text-app-label text-lv-text m-0 font-semibold"
        >
          {label}
        </p>
        {hint ? (
          <p className="text-lv-text-3 text-app-small m-0">{hint}</p>
        ) : null}
      </div>
      {value.length ? (
        <ul ref={list} className="m-0 flex list-none flex-col gap-2 p-0">
          {value.map((line, i) => {
            const wrong = problemAt(problems, `${name}.${i}`);
            return (
              <li key={i} className="flex min-w-0 flex-col gap-1">
                <span className="flex min-w-0 items-center gap-1">
                  <input
                    aria-label={`${label}: ${WORDS.outcome(i + 1)}`}
                    aria-invalid={wrong ? true : undefined}
                    aria-describedby={wrong ? `${id}-${i}` : undefined}
                    value={line}
                    maxLength={long}
                    dir="auto"
                    disabled={disabled}
                    placeholder={i === 0 ? example : undefined}
                    onChange={(event) =>
                      onChange(
                        value.map((one, at) =>
                          at === i ? event.target.value : one
                        )
                      )
                    }
                    onKeyDown={(event) => {
                      if (
                        event.key !== 'Enter' ||
                        event.nativeEvent.isComposing
                      )
                        return;
                      event.preventDefault();
                      if (line.trim() && i === value.length - 1 && i + 1 < most)
                        add();
                      else focus(i + 1);
                    }}
                    className={cn(fieldBox, 'min-w-0 flex-1')}
                  />
                  <IconButton
                    label={`${label}: ${WORDS.removeLine(i + 1)}`}
                    tip={WORDS.remove}
                    icon={<CloseIcon size={16} />}
                    disabled={disabled}
                    onClick={() => onChange(value.filter((_, at) => at !== i))}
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
              </li>
            );
          })}
        </ul>
      ) : null}
      {value.length < most ? (
        <span>
          <Button
            size="sm"
            disabled={disabled}
            onClick={add}
            aria-label={`${label}: ${WORDS.addLine}`}
          >
            <PlusIcon size={16} />
            {WORDS.addLine}
          </Button>
        </span>
      ) : null}
    </div>
  );
}

/** A list of things with a few answers each: materials, teachers, promises. */
function CardsField<One>({
  label,
  hint,
  add,
  name,
  most,
  start,
  nameOf,
  value,
  onChange,
  problems,
  disabled,
  children,
}: Of<One[]> & {
  label: string;
  hint?: string;
  add: string;
  name: string;
  most: number;
  start: One;
  nameOf: (one: One) => string;
  children: (
    one: One,
    set: (patch: Partial<One>) => void,
    wrong: (field: string) => string | undefined
  ) => ReactNode;
}) {
  const id = useId();
  const list = useRef<HTMLUListElement>(null);
  return (
    <div
      role="group"
      aria-labelledby={`${id}-label`}
      data-cards={name}
      className="flex min-w-0 flex-col gap-3"
    >
      <div>
        <p
          id={`${id}-label`}
          className="text-app-label text-lv-text m-0 font-semibold"
        >
          {label}
        </p>
        {hint ? (
          <p className="text-lv-text-3 text-app-small m-0">{hint}</p>
        ) : null}
      </div>
      {value.length ? (
        <ul ref={list} className="m-0 flex list-none flex-col gap-3 p-0">
          {value.map((one, i) => (
            <li
              key={i}
              className="border-lv-line rounded-app-lg flex min-w-0 flex-col gap-3 border p-3"
            >
              {children(
                one,
                (patch) =>
                  onChange(
                    value.map((other, at) =>
                      at === i ? tidy({ ...other, ...patch }) : other
                    )
                  ),
                (field) => problemAt(problems, `${name}.${i}.${field}`)
              )}
              <div className="flex items-center justify-between gap-2">
                <span className="text-lv-text-2 text-app-small">
                  {problemIn(problems, `${name}.${i}`)
                    ? COURSE_WORDS.notSaved
                    : null}
                </span>
                <Button
                  size="sm"
                  look="ghost"
                  disabled={disabled}
                  aria-label={WORDS.removeNamed(nameOf(one) || label)}
                  onClick={() => onChange(value.filter((_, at) => at !== i))}
                >
                  {WORDS.remove}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
      {value.length < most ? (
        <span>
          <Button
            size="sm"
            disabled={disabled}
            onClick={() => {
              onChange([...value, start]);
              requestAnimationFrame(() =>
                list.current?.lastElementChild
                  ?.querySelector<HTMLElement>('input, select, textarea')
                  ?.focus()
              );
            }}
          >
            <PlusIcon size={16} />
            {add}
          </Button>
        </span>
      ) : null}
    </div>
  );
}

/** An empty box is no answer, not an empty one. */
const tidy = <One,>(one: One): One =>
  Object.fromEntries(
    Object.entries(one as object).filter(
      ([, value]) => value !== undefined && value !== '' && value !== false
    )
  ) as One;

type List<Name extends keyof Facts> = NonNullable<Facts[Name]>;

export function MaterialsField(props: Of<List<'materials'>>) {
  const { disabled } = props;
  return (
    <CardsField
      {...props}
      name="materials"
      label={WORDS.materials}
      hint={WORDS.materialsHint}
      add={WORDS.addMaterial}
      most={50}
      start={{ name: '' }}
      nameOf={(one) => one.name}
    >
      {(one, set, wrong) => (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <TextField
              label={WORDS.materialName}
              value={one.name ?? ''}
              maxLength={200}
              disabled={disabled}
              error={wrong('name')}
              onChange={(event) => set({ name: event.target.value })}
            />
            <TextField
              label={WORDS.materialLink}
              optional
              type="url"
              inputMode="url"
              value={one.link ?? ''}
              disabled={disabled}
              error={wrong('link')}
              onChange={(event) =>
                set({
                  link: event.target.value.trim(),
                  // Nothing is earned from a link that isn't there.
                  ...(event.target.value.trim() ? {} : { paid_link: false }),
                })
              }
            />
          </div>
          <Checkbox
            label={WORDS.materialIncluded}
            checked={one.included ?? false}
            disabled={disabled}
            onChange={(event) => set({ included: event.target.checked })}
          />
          {one.link ? (
            <Checkbox
              label={WORDS.materialPaid}
              hint={WORDS.materialPaidHint}
              checked={one.paid_link ?? false}
              disabled={disabled}
              onChange={(event) => set({ paid_link: event.target.checked })}
            />
          ) : null}
        </>
      )}
    </CardsField>
  );
}

export function TeachersField({
  workspaceId,
  ...props
}: Of<List<'teachers'>> & { workspaceId: string }) {
  const { disabled } = props;
  return (
    <CardsField
      {...props}
      name="teachers"
      label={WORDS.parts.teachers}
      add={WORDS.addTeacher}
      most={20}
      start={{ name: '' }}
      nameOf={(one) => one.name}
    >
      {(one, set, wrong) => (
        <>
          <TextField
            label={WORDS.teacherName}
            value={one.name ?? ''}
            maxLength={100}
            disabled={disabled}
            error={wrong('name')}
            onChange={(event) => set({ name: event.target.value })}
          />
          <TextArea
            label={WORDS.teacherAbout}
            optional
            rows={3}
            value={one.about ?? ''}
            maxLength={1000}
            disabled={disabled}
            onChange={(event) => set({ about: event.target.value })}
          />
          <TeacherPicture
            workspaceId={workspaceId}
            name={one.name ?? ''}
            value={one.picture}
            disabled={disabled}
            onChange={(picture) => set({ picture })}
          />
        </>
      )}
    </CardsField>
  );
}

/** A teacher's picture, one of the page's own public pictures. */
function TeacherPicture({
  workspaceId,
  name,
  value,
  onChange,
  disabled,
}: {
  workspaceId: string;
  name: string;
  value: string | undefined;
  onChange: (url: string | undefined) => void;
  disabled?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const upload = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setFailed(null);
    const answer = await pictureUploader(workspaceId)(file, 'avatar').catch(
      () => ({ error: COURSE_WORDS.refused['try-again'] })
    );
    setBusy(false);
    if ('url' in answer) onChange(answer.url);
    else setFailed(answer.error);
  };
  return (
    <div className="flex flex-wrap items-center gap-3">
      {value ? (
        // The creator's own picture, already made small when it was sent.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={value}
          alt=""
          className="size-12 shrink-0 rounded-full object-cover"
        />
      ) : (
        <Avatar name={name || '?'} large />
      )}
      {disabled ? null : (
        <>
          <FileButton
            words={
              busy
                ? WORDS.pictureSending
                : value
                  ? WORDS.pictureOther
                  : WORDS.picture
            }
            accept="image/*"
            onFiles={([file]) => void upload(file)}
          />
          {value ? (
            <Button look="ghost" onClick={() => onChange(undefined)}>
              {WORDS.pictureRemove}
            </Button>
          ) : null}
        </>
      )}
      {failed ? (
        <p
          role="alert"
          className="text-lv-danger text-app-small m-0 basis-full"
        >
          {failed}
        </p>
      ) : null}
    </div>
  );
}

export function ClaimsField(props: Of<List<'claims'>>) {
  const { disabled } = props;
  return (
    <CardsField
      {...props}
      name="claims"
      label={WORDS.claims}
      hint={WORDS.claimsHint}
      add={WORDS.addClaim}
      most={20}
      start={{ kind: 'result', text: '' }}
      nameOf={(one) => one.text}
    >
      {(one, set, wrong) => (
        <>
          <SelectField
            label={WORDS.claimKind}
            value={one.kind}
            disabled={disabled}
            onChange={(event) =>
              set({ kind: event.target.value as typeof one.kind })
            }
          >
            {Object.entries(WORDS.claimKinds).map(([kind, label]) => (
              <option key={kind} value={kind}>
                {label}
              </option>
            ))}
          </SelectField>
          <TextArea
            label={WORDS.claimText}
            rows={2}
            value={one.text ?? ''}
            maxLength={500}
            disabled={disabled}
            error={wrong('text')}
            onChange={(event) => set({ text: event.target.value })}
          />
          <TextArea
            label={WORDS.claimProof}
            hint={WORDS.claimProofHint}
            rows={2}
            value={one.proof ?? ''}
            maxLength={500}
            disabled={disabled}
            onChange={(event) => set({ proof: event.target.value })}
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <TextField
              label={WORDS.claimTypical}
              optional
              value={one.typical_result ?? ''}
              maxLength={500}
              disabled={disabled}
              onChange={(event) => set({ typical_result: event.target.value })}
            />
            <TextField
              label={WORDS.claimDate}
              optional
              value={one.date ?? ''}
              maxLength={40}
              disabled={disabled}
              onChange={(event) => set({ date: event.target.value })}
            />
          </div>
        </>
      )}
    </CardsField>
  );
}

export function ApprovalsField(props: Of<List<'approvals'>>) {
  const { disabled } = props;
  return (
    <CardsField
      {...props}
      name="approvals"
      label={WORDS.approvals}
      hint={WORDS.approvalsHint}
      add={WORDS.addApproval}
      most={10}
      start={{ body: '' }}
      nameOf={(one) => one.body}
    >
      {(one, set, wrong) => (
        <div className="grid gap-3 sm:grid-cols-2">
          <TextField
            label={WORDS.approvalBody}
            value={one.body ?? ''}
            maxLength={200}
            disabled={disabled}
            error={wrong('body')}
            onChange={(event) => set({ body: event.target.value })}
          />
          <TextField
            label={WORDS.approvalNumber}
            optional
            value={one.number ?? ''}
            maxLength={100}
            disabled={disabled}
            onChange={(event) => set({ number: event.target.value })}
          />
          <TextField
            label={WORDS.approvalLink}
            optional
            type="url"
            inputMode="url"
            value={one.link ?? ''}
            disabled={disabled}
            error={wrong('link')}
            onChange={(event) => set({ link: event.target.value.trim() })}
          />
          <TextField
            label={WORDS.approvalPlaces}
            optional
            value={one.places ?? ''}
            maxLength={200}
            disabled={disabled}
            onChange={(event) => set({ places: event.target.value })}
          />
        </div>
      )}
    </CardsField>
  );
}
