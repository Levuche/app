'use client';

import { useRef, useState } from 'react';
import { ClockIcon } from '@/components/app-icons';
import { Button } from '@/components/app-ui/button';
import { Dialog } from '@/components/app-ui/dialog';
import { Spinner } from '@/components/app-ui/loading';
import { StatusChip } from '@/components/app-ui/status';
import { LocalTime } from '@/components/local-time';
import { lessonWords } from '@/lib/courses/builder/lesson-doc';
import type { Block, Body } from '@/lib/courses/words';
import { COURSE_WORDS } from '@/lib/courses-copy';
import { lessonVersions, readVersion } from '../actions';
import { useLessonPlace } from './lesson-context';

const WORDS = COURSE_WORDS.versions;
interface Line {
  id: string;
  number: number;
  title: string;
  at: string;
  live: boolean;
  mine: boolean;
}

/** What learners had before, to look at and to put back into the draft. */
export function Versions({
  onPutBack,
}: {
  /** Words when it couldn't be done. */
  onPutBack: (id: string, number: number) => Promise<string | null>;
}) {
  const { workspaceId, courseId, itemId, canEdit } = useLessonPlace();
  const dialog = useRef<HTMLDialogElement>(null);
  const [lines, setLines] = useState<readonly Line[] | null>(null);
  const [looking, setLooking] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [words, setWords] = useState<string | null>(null);
  const read = async () => {
    setLines(null);
    setWords(null);
    setLooking(null);
    const answer = await lessonVersions(workspaceId, courseId, itemId).catch(
      () => null
    );
    if (answer?.ok) setLines(answer.versions);
    else setWords(answer?.message ?? COURSE_WORDS.refused['try-again']);
  };
  return (
    <>
      <Button
        size="sm"
        look="ghost"
        onClick={() => {
          dialog.current?.showModal();
          void read();
        }}
        data-versions-open
      >
        <ClockIcon size={16} />
        {WORDS.open}
      </Button>
      <Dialog
        ref={dialog}
        id="lesson-versions"
        title={WORDS.title}
        under={WORDS.intro}
        detail
      >
        {words ? (
          <div role="alert" className="flex flex-wrap items-center gap-3">
            <p className="text-lv-danger m-0">{words}</p>
            <Button size="sm" onClick={() => void read()}>
              {COURSE_WORDS.again}
            </Button>
          </div>
        ) : null}
        {lines === null ? (
          words ? null : (
            <Spinner label={WORDS.title} />
          )
        ) : lines.length ? (
          <ol className="m-0 flex list-none flex-col gap-3 p-0">
            {lines.map((one) => (
              <li
                key={one.id}
                data-version={one.number}
                className="border-lv-line rounded-app-lg flex min-w-0 flex-col gap-2 border p-3"
              >
                <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                  <span
                    className="min-w-0 font-semibold break-words"
                    dir="auto"
                  >
                    {WORDS.line(one.number, one.title)}
                  </span>
                  {one.live ? (
                    <StatusChip tone="live">{WORDS.live}</StatusChip>
                  ) : null}
                </div>
                <p className="text-lv-text-2 m-0">
                  <LocalTime iso={one.at} />
                  {one.mine ? `, ${WORDS.you}` : ''}
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    aria-expanded={looking === one.id}
                    onClick={() =>
                      setLooking(looking === one.id ? null : one.id)
                    }
                  >
                    {looking === one.id ? WORDS.hide : WORDS.look}
                  </Button>
                  {canEdit ? (
                    <Button
                      size="sm"
                      loading={busy === one.id}
                      disabled={busy !== null}
                      onClick={() => {
                        setBusy(one.id);
                        void onPutBack(one.id, one.number).then((why) => {
                          setBusy(null);
                          setWords(why);
                          if (why === null) dialog.current?.close();
                        });
                      }}
                      data-version-back
                    >
                      {WORDS.putBack}
                    </Button>
                  ) : null}
                </div>
                {looking === one.id ? <Inside version={one.id} /> : null}
              </li>
            ))}
          </ol>
        ) : (
          <p className="m-0">{WORDS.none}</p>
        )}
      </Dialog>
    </>
  );
}

/** What was in it, in words: enough to know it again. */
function Inside({ version }: { version: string }) {
  const { workspaceId, courseId, itemId } = useLessonPlace();
  const asked = useRef(false);
  const [body, setBody] = useState<(Body & { readable: boolean }) | null>(null);
  const [words, setWords] = useState<string | null>(null);
  const load = (node: HTMLElement | null) => {
    if (!node || asked.current) return;
    asked.current = true;
    void readVersion(workspaceId, courseId, itemId, version)
      .catch(() => null)
      .then((answer) =>
        answer?.ok
          ? setBody(answer.body)
          : setWords(answer?.message ?? COURSE_WORDS.refused['try-again'])
      );
  };
  return (
    <div
      ref={load}
      data-version-inside
      className="border-lv-line flex min-w-0 flex-col gap-2 border-t pt-2"
    >
      {words ? (
        <p role="alert" className="text-lv-danger m-0">
          {words}
        </p>
      ) : !body ? (
        <Spinner label={WORDS.look} />
      ) : (
        <>
          {body.readable ? null : (
            <p className="text-lv-text-2 m-0">{WORDS.unreadable}</p>
          )}
          {body.blocks.length || body.questions.length ? null : (
            <p className="text-lv-text-2 m-0">{COURSE_WORDS.lesson.empty}</p>
          )}
          {body.blocks.map((one) => (
            <p key={one.id} className="m-0 min-w-0 break-words" dir="auto">
              {one.type === 'text' ? null : (
                <span className="text-lv-text-2">
                  {one.type === 'unknown'
                    ? COURSE_WORDS.part.unknown
                    : COURSE_WORDS.lesson.parts[one.type]}
                  {wordsOf(one) ? ': ' : ''}
                </span>
              )}
              <span className="whitespace-pre-wrap">{wordsOf(one)}</span>
            </p>
          ))}
          {body.questions.length ? (
            <>
              <p className="m-0 font-semibold">
                {WORDS.questions(body.questions.length)}
              </p>
              <ol className="m-0 ps-6">
                {body.questions.map((one) => (
                  <li key={one.id} dir="auto">
                    {one.text}
                  </li>
                ))}
              </ol>
            </>
          ) : null}
        </>
      )}
    </div>
  );
}

function wordsOf(part: Block): string {
  switch (part.type) {
    case 'text':
    case 'callout':
      return lessonWords(part.text);
    case 'code_text':
      return part.text;
    case 'video':
    case 'audio':
    case 'pdf':
      return part.title ?? '';
    case 'file':
      return part.name ?? part.title ?? '';
    case 'picture':
      return part.alt || part.caption || '';
    case 'embed':
      return part.title ?? part.url;
    case 'link':
      return `${part.text} (${part.url})`;
    case 'checklist':
      return part.items.map((one) => one.text).join(', ');
    case 'question':
      return part.question.text;
    default:
      return '';
  }
}
