'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Banner } from '@/components/app-ui/banner';
import { Button } from '@/components/app-ui/button';
import { Checkbox, Radio } from '@/components/app-ui/choice';
import { TextArea } from '@/components/app-ui/field';
import { StatusChip } from '@/components/app-ui/status';
import { LocalTime } from '@/components/local-time';
import { settled } from '@/lib/courses/builder/leaving';
import {
  type CourseScreen,
  courseScreenPath,
  lessonPath,
} from '@/lib/courses/builder/paths';
import type { PublishCheck } from '@/lib/courses/content-store';
import type { PublishCode, PublishProblem } from '@/lib/courses/publish-rules';
import type { ItemChange } from '@/lib/courses/release-changes';
import { COURSE_WORDS } from '@/lib/courses-copy';
import { checkCourse, publishCourse } from './actions';

const WORDS = COURSE_WORDS.publish;
/** What fits before "Show all". */
const SHOWN = 20;
const NOTE_MAX = 500;

/** Problems of the whole course, and where each is put right. */
const COURSE_WIDE: Partial<Record<PublishCode, CourseScreen>> = {
  'no-lessons': 'outline',
  'finish-names-missing': 'finish',
  'finish-never': 'finish',
  'claim-no-proof': 'details',
  'file-not-ready': 'details',
  'file-not-checked': 'details',
  'file-blocked': 'details',
  'file-missing': 'details',
};
/** Put right in the outline or when lessons open, not in the lesson's text. */
const BY_RULE: Partial<Record<PublishCode, CourseScreen>> = {
  'too-deep': 'outline',
  'bad-parent': 'outline',
  'waits-for-missing': 'schedule',
  'waits-in-a-circle': 'schedule',
  'waits-outside-tier': 'schedule',
  'nothing-to-pass': 'schedule',
  'no-group-date': 'schedule',
  'required-after-finish': 'schedule',
};

/**
 * Everything a publish does, read before it's done: what changes, what
 * stands in the way, what would be better, and what happens to people who
 * would lose something. When the course changed meanwhile, nothing goes out
 * and the list is drawn again (docs/COURSES.md, "Publishing").
 */
export function PublishForm({
  workspaceId,
  courseId,
  first,
  takenDown,
  canPublish,
  freeLesson,
}: {
  workspaceId: string;
  courseId: string;
  first: PublishCheck;
  takenDown: boolean;
  canPublish: boolean;
  /** Whether a lesson can be seen before buying. */
  freeLesson: boolean;
}) {
  const router = useRouter();
  const [check, setCheck] = useState(first);
  const [note, setNote] = useState('');
  const [notify, setNotify] = useState(false);
  const [oldBuyers, setOldBuyers] = useState<'keep' | 'take' | null>(null);
  const [busy, setBusy] = useState(false);
  const [words, setWords] = useState<string | null>(null);
  const [done, setDone] = useState<{ first: boolean } | null>(null);
  const top = useRef<HTMLDivElement>(null);

  const say = (message: string) => {
    setWords(message);
    requestAnimationFrame(() => top.current?.focus());
  };
  const look = async () => {
    const answer = await checkCourse(workspaceId, courseId).catch(() => null);
    if (answer?.ok) {
      setCheck(answer.check);
      setWords(null);
    } else say(answer?.message ?? COURSE_WORDS.refused['try-again']);
  };
  // A lesson left a moment ago may have been saved after this was read.
  useEffect(() => {
    let left = false;
    void settled().then(async (waited) => {
      if (!waited || left) return;
      const answer = await checkCourse(workspaceId, courseId).catch(() => null);
      if (!left && answer?.ok) setCheck(answer.check);
    });
    return () => {
      left = true;
    };
  }, [workspaceId, courseId]);

  const { live, changes, stops, losses, hints } = check;
  const isFirst = live === null;
  const nothing = !check.changed;
  const going = async () => {
    if (losses.length && !oldBuyers) return say(WORDS.pickOne);
    setBusy(true);
    const answer = await publishCourse(workspaceId, courseId, {
      draftRev: check.draftRev,
      seen: live?.number ?? 0,
      note: isFirst ? '' : note,
      notify: !isFirst && notify,
      oldBuyers: losses.length ? oldBuyers : null,
    }).catch(() => null);
    setBusy(false);
    if (answer?.ok) {
      setCheck(answer.check);
      setNote('');
      setNotify(false);
      setOldBuyers(null);
      setWords(null);
      setDone({ first: isFirst });
      requestAnimationFrame(() => top.current?.focus());
      // The state beside the course's name is drawn by the server.
      router.refresh();
      return;
    }
    if (answer && 'check' in answer && answer.check) setCheck(answer.check);
    setDone(null);
    say(answer?.message ?? COURSE_WORDS.refused['try-again']);
  };

  const titles = new Map(check.items.map((one) => [one.id, one.title]));
  const named = (id: string) =>
    titles.get(id) ?? COURSE_WORDS.finish.pickedGone;
  const heading = 'font-app-display text-lead m-0 font-semibold';
  return (
    <div
      data-publish={nothing ? 'nothing' : stops.length ? 'stopped' : 'ready'}
      className="flex max-w-180 min-w-0 flex-col gap-6"
    >
      <div
        ref={top}
        tabIndex={-1}
        className="focus-visible:outline-lv-focus flex min-w-0 flex-col gap-3 outline-offset-4"
      >
        {done ? (
          <div role="status" data-published>
            <Banner tone="ok" title={done.first ? WORDS.doneFirst : WORDS.done}>
              {done.first ? WORDS.doneFirstBody : null}
            </Banner>
          </div>
        ) : null}
        {words ? (
          <div role="alert" data-publish-words>
            <Banner
              tone="warn"
              title={words}
              action={
                <Button onClick={() => void look()}>{WORDS.lookAgain}</Button>
              }
            />
          </div>
        ) : null}
        {takenDown ? (
          <Banner tone="warn" title={COURSE_WORDS.refused['taken-down']} />
        ) : null}
        <p className="m-0">
          {live ? (
            <>
              {WORDS.live} <LocalTime iso={live.publishedAt} />.
            </>
          ) : (
            WORDS.never
          )}
        </p>
        {nothing && !done ? (
          <p className="m-0 font-semibold" data-nothing>
            {WORDS.nothing}
          </p>
        ) : null}
      </div>

      {stops.length && !nothing ? (
        <section className="flex min-w-0 flex-col gap-3" data-stops>
          <h3 className={heading}>{WORDS.stops(stops.length)}</h3>
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {stops.map((stop, i) => (
              <Stop
                key={i}
                stop={stop}
                title={stop.item ? named(stop.item) : null}
                href={hrefOf(stop, workspaceId, courseId)}
              />
            ))}
          </ul>
        </section>
      ) : null}

      {nothing ? null : (
        <section className="flex min-w-0 flex-col gap-3" data-changes>
          <h3 className={heading}>{WORDS.changes}</h3>
          {isFirst ? (
            <p className="m-0">
              {WORDS.first(
                check.items.filter((one) => one.kind !== 'section').length
              )}
            </p>
          ) : (
            <Changes changes={changes} details={check.detailsChanged} />
          )}
        </section>
      )}

      {losses.length ? (
        <fieldset
          disabled={!canPublish}
          data-losses
          className="border-lv-line rounded-app-lg m-0 flex min-w-0 flex-col gap-3 border p-4"
        >
          <legend className="text-lead px-1 font-semibold">
            {WORDS.losses}
          </legend>
          <p className="m-0">{WORDS.lossesIntro}</p>
          <ul className="m-0 ps-5">
            {losses.map((loss) => (
              <li key={loss.offer}>
                {WORDS.loss(
                  check.offers.find((one) => one.id === loss.offer)?.name ?? '',
                  loss.items.map(named).join(', ')
                )}
              </li>
            ))}
          </ul>
          <Radio
            name="old-buyers"
            label={WORDS.keep}
            hint={WORDS.keepHint}
            checked={oldBuyers === 'keep'}
            onChange={() => setOldBuyers('keep')}
          />
          <Radio
            name="old-buyers"
            label={WORDS.take}
            hint={WORDS.takeHint}
            checked={oldBuyers === 'take'}
            onChange={() => setOldBuyers('take')}
          />
        </fieldset>
      ) : null}

      {hints.length || (!freeLesson && !nothing) ? (
        <Hints
          hints={hints}
          noPreview={!freeLesson}
          named={named}
          hrefOf={(item) => lessonPath(workspaceId, courseId, item)}
        />
      ) : null}

      {canPublish && !takenDown && !nothing ? (
        <div className="border-lv-line flex min-w-0 flex-col gap-4 border-t pt-5">
          {isFirst ? null : (
            <>
              <TextArea
                label={WORDS.note}
                hint={WORDS.noteHint}
                optional
                rows={2}
                maxLength={NOTE_MAX}
                dir="auto"
                value={note}
                count={
                  note.length > NOTE_MAX - 100
                    ? { used: note.length, max: NOTE_MAX }
                    : undefined
                }
                onChange={(event) => setNote(event.target.value)}
              />
              <Checkbox
                label={WORDS.notify}
                hint={WORDS.notifyHint}
                checked={notify}
                onChange={(event) => setNotify(event.target.checked)}
              />
            </>
          )}
          <span>
            <Button
              look="primary"
              loading={busy}
              disabled={stops.length > 0}
              onClick={() => void going()}
              data-publish-go
            >
              {busy ? WORDS.going : isFirst ? WORDS.goFirst : WORDS.go}
            </Button>
          </span>
        </div>
      ) : null}
      {canPublish ? null : <p className="text-lv-text-2 m-0">{WORDS.mayNot}</p>}
    </div>
  );
}

function hrefOf(
  { code, item }: PublishProblem,
  workspaceId: string,
  courseId: string
): string {
  const screen = item ? BY_RULE[code] : (COURSE_WIDE[code] ?? 'outline');
  return item && !screen
    ? lessonPath(workspaceId, courseId, item)
    : courseScreenPath(workspaceId, courseId, screen);
}

function Stop({
  stop,
  title,
  href,
}: {
  stop: PublishProblem;
  /** The lesson it's about. */
  title: string | null;
  href: string;
}) {
  return (
    <li
      data-stop={stop.code}
      className="border-lv-line rounded-app-md flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-1 border p-3"
    >
      <span className="min-w-0">
        {title === null ? null : (
          <span className="block font-semibold break-words" dir="auto">
            {title}
          </span>
        )}
        {WORDS.stop[stop.code]}
      </span>
      <Link
        href={href}
        aria-label={title === null ? undefined : `${WORDS.fixHere}: ${title}`}
        className="text-lv-link inline-flex min-h-8 items-center pointer-coarse:min-h-11"
      >
        {WORDS.fixHere}
      </Link>
    </li>
  );
}

function Changes({
  changes,
  details,
}: {
  changes: readonly ItemChange[];
  details: boolean;
}) {
  const [all, setAll] = useState(false);
  if (!changes.length && !details)
    return <p className="m-0">{WORDS.onlyNotes}</p>;
  const shown = all ? changes : changes.slice(0, SHOWN);
  return (
    <>
      <ul className="border-lv-line rounded-app-lg m-0 flex list-none flex-col border p-0">
        {details ? (
          <li className="border-lv-line flex min-w-0 flex-wrap items-center gap-2 border-b p-3 last:border-b-0">
            <span className="min-w-0 flex-1">{WORDS.details}</span>
            <StatusChip>{WORDS.what.inside}</StatusChip>
          </li>
        ) : null}
        {shown.map((one) => (
          <li
            key={one.item}
            data-change={one.what.join(' ')}
            className="border-lv-line flex min-w-0 flex-wrap items-center gap-2 border-b p-3 last:border-b-0"
          >
            <span className="min-w-0 flex-1 basis-48">
              <span className="block break-words" dir="auto">
                {one.kind === 'lesson' ? null : (
                  <span className="text-lv-text-2">
                    {COURSE_WORDS.itemKinds[one.kind]}:{' '}
                  </span>
                )}
                {one.title}
              </span>
              {one.was ? (
                <span className="text-lv-text-2 text-app-small block">
                  {WORDS.was(one.was)}
                </span>
              ) : null}
            </span>
            {one.what.map((what) => (
              <StatusChip
                key={what}
                tone={
                  what === 'new' ? 'ok' : what === 'removed' ? 'fix' : 'plain'
                }
              >
                {WORDS.what[what]}
              </StatusChip>
            ))}
          </li>
        ))}
      </ul>
      {shown.length < changes.length ? (
        <span>
          <Button size="sm" onClick={() => setAll(true)}>
            {WORDS.all(changes.length)}
          </Button>
        </span>
      ) : null}
    </>
  );
}

/** What nobody has to do. */
function Hints({
  hints,
  noPreview,
  named,
  hrefOf,
}: {
  hints: PublishCheck['hints'];
  noPreview: boolean;
  named: (item: string) => string;
  hrefOf: (item: string) => string;
}) {
  const said = hints.flatMap(({ item, ...counts }) =>
    (['undescribed', 'uncaptioned', 'unread'] as const)
      .filter((name) => counts[name] > 0)
      .map((name) => ({ item, name, n: counts[name] }))
  );
  if (!said.length && !noPreview) return null;
  return (
    <section data-hints>
      <details open={said.length + Number(noPreview) <= 5}>
        <summary className="text-lead cursor-pointer font-semibold">
          {WORDS.hints}
        </summary>
        <ul className="m-0 mt-2 flex flex-col gap-2 ps-5">
          {noPreview ? <li>{WORDS.hint.noPreview}</li> : null}
          {said.map(({ item, name, n }) => (
            <li key={`${item}-${name}`}>
              <Link href={hrefOf(item)} className="text-lv-link" dir="auto">
                {named(item)}
              </Link>
              : {WORDS.hint[name](n)}
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}
