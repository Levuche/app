'use client';

import { useRouter } from 'next/navigation';
import { type FormEvent, useRef, useState } from 'react';
import { Button, ButtonLink } from '@/components/app-ui/button';
import { ChevronDownIcon } from '@/components/app-icons';
import { courseScreenPath, coursesPath } from '@/lib/courses/builder/paths';
import { languageName, zoneName } from '@/lib/courses/builder/languages';
import type { NewCourse } from '@/lib/courses/content-store';
import type { Problem } from '@/lib/courses/words';
import { COURSE_WORDS } from '@/lib/courses-copy';
import { createCourse } from '../actions';
import {
  AboutFields,
  type Basics,
  PlaceFields,
  TeachingFields,
  useOwnZone,
} from '../basics';

const WORDS = COURSE_WORDS.create;
/** Nothing is chosen for them: each says something to a buyer. */
const ASKED = ['title', 'subject', 'purpose', 'teachingKind'] as const;

/**
 * New course: what it is, then how it's taught. Language, time zone and age
 * are filled in from the page and this browser, and shown folded with what
 * they are. It leads straight to the course's lessons.
 */
export function NewCourseForm({
  workspaceId,
  language,
}: {
  workspaceId: string;
  language: string;
}) {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const zone = useOwnZone() ?? 'UTC';
  const [typed, setTyped] = useState<Basics>({
    title: '',
    summary: '',
    subject: '',
    purpose: '',
    teachingKind: '',
    teacherContact: 'none',
    language,
    timezone: '',
    learnerAge: 'adults',
    ageFrom: null,
    ageTo: null,
  });
  const value = { ...typed, timezone: typed.timezone || zone };
  const [problems, setProblems] = useState<Problem[]>([]);
  const [failed, setFailed] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const change = (next: Basics) => {
    // A box that was changed isn't wrong any more until it's sent again.
    setProblems((was) =>
      was.filter(
        ({ at }) => next[at as keyof Basics] === value[at as keyof Basics]
      )
    );
    setTyped(next);
  };
  const wrong = (found: Problem[]) => {
    setProblems(found);
    requestAnimationFrame(() =>
      form.current
        ?.querySelector<HTMLElement>(
          '[aria-invalid=true], [data-choice][aria-describedby] input'
        )
        ?.focus()
    );
  };
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setFailed(null);
    const missing = ASKED.filter((name) => !value[name].trim());
    if (missing.length)
      return wrong(missing.map((at) => ({ at, what: 'missing' })));
    setBusy(true);
    const answer = await createCourse(workspaceId, {
      ...value,
      summary: value.summary?.trim() || null,
    } as NewCourse).catch(() => ({
      ok: false as const,
      message: COURSE_WORDS.refused['try-again'] as string,
      problems: undefined,
    }));
    if (answer.ok) {
      // Still busy until the lessons are there: a second press makes no
      // second course.
      router.push(courseScreenPath(workspaceId, answer.id));
      return;
    }
    setBusy(false);
    if (answer.problems?.length) wrong(answer.problems);
    else setFailed(answer.message);
  };
  const fields = { value, onChange: change, problems, disabled: busy };
  return (
    <form
      ref={form}
      noValidate
      onSubmit={(event) => void submit(event)}
      data-new-course-form
      className="max-w-app-form flex min-w-0 flex-col gap-6"
    >
      <AboutFields {...fields} />
      <TeachingFields {...fields} />
      <details
        className="group border-lv-line rounded-app-lg border"
        open={problems.some(({ at }) =>
          ['language', 'timezone', 'learnerAge', 'ageFrom', 'ageTo'].includes(
            at
          )
        )}
      >
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 px-4 py-3">
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="font-semibold">{WORDS.more}</span>
            <span className="text-lv-text-2 text-app-small">
              {languageName(value.language)} · {zoneName(value.timezone)} ·{' '}
              {
                COURSE_WORDS.ages[
                  value.learnerAge as keyof typeof COURSE_WORDS.ages
                ]
              }
            </span>
          </span>
          <ChevronDownIcon className="shrink-0 transition-transform group-open:rotate-180 motion-reduce:transition-none" />
        </summary>
        <div className="border-lv-line flex flex-col gap-6 border-t p-4">
          <p className="text-lv-text-2 m-0">{WORDS.moreHint}</p>
          <PlaceFields {...fields} />
        </div>
      </details>
      {failed ? (
        <p role="alert" className="text-lv-danger m-0">
          {failed}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" look="primary" loading={busy} data-make-course>
          {WORDS.go}
        </Button>
        <ButtonLink look="ghost" href={coursesPath(workspaceId)}>
          {WORDS.cancel}
        </ButtonLink>
      </div>
    </form>
  );
}
