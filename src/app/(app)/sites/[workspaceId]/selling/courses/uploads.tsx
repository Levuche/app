'use client';

import {
  createContext,
  type ReactNode,
  useContext,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { CloseIcon } from '@/components/app-icons';
import { Button } from '@/components/app-ui/button';
import { Progress } from '@/components/app-ui/loading';
import { IconButton } from '@/components/icon-button';
import {
  type MediaView,
  saveCaptions,
  uploadMedia,
} from '@/lib/courses/builder/media';
import { type Upload, uploadQueue } from '@/lib/courses/builder/upload-queue';
import type { MediaKind } from '@/lib/courses/words';
import { COURSE_WORDS } from '@/lib/courses-copy';
import { fillLesson } from './actions';

const WORDS = COURSE_WORDS.uploads;

/** A file for a lesson, with captions found beside it. */
export interface LessonFile {
  courseId: string;
  itemId: string;
  kind: MediaKind;
  language: string;
  file: File;
  captions?: { file: File; language: string | null }[];
  /** The part it was chosen for. */
  block?: string;
}

/** A lesson on the screen takes its own files in; false: not any more. */
type Taker = (job: LessonFile, media: MediaView) => boolean;
interface Uploads {
  add: (files: LessonFile[]) => void;
  again: (id: number) => void;
  stop: (id: number) => void;
  /** While a lesson is open its files go to it, and are shown in it. */
  open: (itemId: string, take: Taker) => () => void;
}
const UploadsContext = createContext<Uploads>({
  add: () => {},
  again: () => {},
  stop: () => {},
  open: () => () => {},
});
/** Sends files into lessons, in the background of every course screen. */
export const useUploads = () => useContext(UploadsContext);

/** A file on its way, and the part it's for. */
export type OnItsWay = Upload<File, LessonFile>;
/** Apart from the rest: it changes with every percent. */
const OnItsWayContext = createContext<readonly OnItsWay[]>([]);
export const useOnItsWay = () => useContext(OnItsWayContext);

export function UploadsProvider({
  workspaceId,
  children,
}: {
  workspaceId: string;
  children: ReactNode;
}) {
  const [all, setAll] = useState<readonly OnItsWay[]>([]);
  /** Lessons open now: their files are shown in them, not at the foot. */
  const [openNow, setOpenNow] = useState<readonly string[]>([]);
  const [takers] = useState(() => new Map<string, Taker>());
  const [queue] = useState(() =>
    uploadQueue<File, LessonFile, MediaView>({
      send: async (file, job, onPercent, signal) => {
        const answer = await uploadMedia(workspaceId, file, {
          kind: job.kind,
          language: job.language,
          signal,
          onProgress: (sent, whole) =>
            onPercent(whole > 0 ? Math.round((sent / whole) * 100) : 0),
        });
        return answer.ok ? answer : { ok: false, words: answer.words };
      },
      place: async (media, job) => {
        if (!takers.get(job.itemId)?.(job, media)) {
          const answer = await fillLesson(
            workspaceId,
            job.courseId,
            job.itemId,
            [{ kind: job.kind, media: media.id, block: job.block }]
          );
          if (!answer.ok) return WORDS.notSaved;
        }
        // The film is in its lesson either way: captions that can't be read
        // are said, and can be added there.
        for (const { file, language } of job.captions ?? []) {
          const kept = await saveCaptions(workspaceId, media.id, {
            language: language ?? job.language,
            text: await file.text(),
          });
          if (!kept.ok) return kept.words;
        }
        return null;
      },
      onChange: (next) => setAll(next),
      failedWords: COURSE_WORDS.refused['try-again'],
    })
  );
  const busy = all.some(
    (one) => one.state === 'waiting' || one.state === 'sending'
  );
  useEffect(() => {
    if (!busy) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [busy]);
  const open = useCallback<Uploads['open']>(
    (itemId, take) => {
      takers.set(itemId, take);
      setOpenNow((was) => [...was, itemId]);
      return () => {
        if (takers.get(itemId) === take) takers.delete(itemId);
        setOpenNow((was) => {
          const at = was.indexOf(itemId);
          return was.filter((_, i) => i !== at);
        });
      };
    },
    [takers]
  );
  const value = useMemo<Uploads>(
    () => ({
      add: (files) =>
        queue.add(
          files.map((job) => ({ file: job.file, name: job.file.name, job }))
        ),
      again: queue.again,
      stop: queue.stop,
      open,
    }),
    [queue, open]
  );
  const elsewhere = all.filter(
    (one) => !one.job || !openNow.includes(one.job.itemId)
  );
  return (
    <UploadsContext.Provider value={value}>
      <OnItsWayContext.Provider value={all}>
        {children}
      </OnItsWayContext.Provider>
      {elsewhere.length ? (
        <UploadsPanel
          all={elsewhere}
          busy={elsewhere.some(
            (one) => one.state === 'waiting' || one.state === 'sending'
          )}
          onAgain={queue.again}
          onStop={queue.stop}
          onClear={queue.clear}
        />
      ) : null}
    </UploadsContext.Provider>
  );
}

/** What is on its way, at the foot of the screen until it's all here. */
function UploadsPanel({
  all,
  busy,
  onAgain,
  onStop,
  onClear,
}: {
  all: readonly Upload<File>[];
  busy: boolean;
  onAgain: (id: number) => void;
  onStop: (id: number) => void;
  onClear: () => void;
}) {
  const done = all.filter((one) => one.state === 'done').length;
  const failed = all.filter((one) => one.state === 'failed').length;
  return (
    <section
      aria-label={WORDS.title}
      data-uploads
      className="font-app bg-lv-surface border-lv-line sticky bottom-[var(--shell-tabbar-h)] z-10 mt-auto flex flex-col gap-2 border-t px-4 py-3 md:px-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p role="status" className="m-0 font-semibold">
            {busy
              ? WORDS.of(done, all.length)
              : failed
                ? WORDS.some(failed)
                : WORDS.allDone}
          </p>
          {busy ? (
            <p className="text-lv-text-2 text-app-small m-0">
              {WORDS.keepOpen}
            </p>
          ) : null}
        </div>
        {busy ? null : (
          <Button size="sm" onClick={onClear}>
            {WORDS.hide}
          </Button>
        )}
      </div>
      <ul
        // A long list scrolls by itself, by the keyboard too.
        tabIndex={0}
        aria-label={WORDS.title}
        className="focus-visible:outline-lv-focus m-0 flex max-h-40 list-none flex-col gap-1 overflow-y-auto p-0 focus-visible:outline-2"
      >
        {all
          .filter((one) => one.state !== 'done')
          .map((one) => (
            <li
              key={one.id}
              data-upload={one.state}
              className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1"
            >
              <span className="min-w-0 flex-1 basis-40 truncate" dir="auto">
                {one.name}
              </span>
              {one.state === 'failed' ? (
                <>
                  <span className="text-lv-danger text-app-small min-w-0 basis-60">
                    {one.words}
                  </span>
                  <Button size="sm" onClick={() => onAgain(one.id)}>
                    {WORDS.again}
                  </Button>
                </>
              ) : one.state === 'sending' ? (
                <span className="w-40">
                  <Progress
                    value={one.percent / 100}
                    label={`${one.name}: ${WORDS.sending(one.percent)}`}
                  />
                </span>
              ) : (
                <span className="text-lv-text-2 text-app-small">
                  {WORDS.waiting}
                </span>
              )}
              <IconButton
                label={`${WORDS.stop}: ${one.name}`}
                tip={WORDS.stop}
                icon={<CloseIcon size={16} />}
                onClick={() => onStop(one.id)}
              />
            </li>
          ))}
      </ul>
    </section>
  );
}
