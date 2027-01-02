'use client';

import { cn } from '@levuche/kit';
import { type DragEvent, type ReactNode, useId, useRef, useState } from 'react';
import { Button } from '@/components/app-ui/button';
import { Progress } from '@/components/app-ui/loading';
import { StatusChip } from '@/components/app-ui/status';
import type { ChipTone } from '@/lib/app-ui';
import { kindOfFile } from '@/lib/courses/builder/import';
import { ACCEPT, type MediaStatus } from '@/lib/courses/builder/media';
import { lengthWords } from '@/lib/courses/builder/say';
import { sizeWords } from '@/lib/courses/media-view';
import type { MediaKind } from '@/lib/courses/words';
import { COURSE_WORDS } from '@/lib/courses-copy';
import { useOnItsWay, useUploads } from '../uploads';
import { useLessonPlace } from './lesson-context';

const WORDS = COURSE_WORDS.part;
const TONES: Record<MediaStatus, ChipTone> = {
  uploading: 'info',
  processing: 'info',
  checking: 'info',
  ready: 'ok',
  failed: 'fix',
  blocked: 'fix',
};

/**
 * One file of a lesson: choose or drop it, see it go, see why it didn't
 * arrive, use another. The same box for every kind, and for a question's
 * picture (`small`). It's sent on while the creator writes, or goes to
 * another screen of the course.
 */
export function FileBox({
  block,
  kind,
  media,
  label,
  small,
  children,
}: {
  /** The part, and for a picture in a question where in it. */
  block: string;
  kind: MediaKind;
  media: string | undefined;
  /** The button's words when nothing is chosen. */
  label?: string;
  small?: boolean;
  /** Once it's there: what to do with it. */
  children?: ReactNode;
}) {
  const { courseId, itemId, language, canEdit, files } = useLessonPlace();
  const uploads = useUploads();
  const going = useOnItsWay().findLast(
    (one) =>
      one.job?.itemId === itemId &&
      one.job.block === block &&
      one.state !== 'done'
  );
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  const [over, setOver] = useState(false);
  const [wrong, setWrong] = useState(false);
  const file = media ? files.get(media) : undefined;
  const missing = media !== undefined && media !== '' && files.isMissing(media);

  const choose = (chosen: File | undefined) => {
    if (!chosen) return;
    // Any file may be kept as one to download; the rest must fit.
    if (kind !== 'file' && kindOfFile(chosen.name, chosen.type) !== kind) {
      setWrong(true);
      return;
    }
    setWrong(false);
    if (going) uploads.stop(going.id);
    uploads.add([{ courseId, itemId, kind, language, file: chosen, block }]);
  };
  const dropping = {
    onDragOver: (event: DragEvent) => {
      if (!event.dataTransfer.types.includes('Files')) return;
      event.preventDefault();
      event.stopPropagation();
      setOver(true);
    },
    onDragLeave: () => setOver(false),
    onDrop: (event: DragEvent) => {
      if (!event.dataTransfer.types.includes('Files')) return;
      event.preventDefault();
      event.stopPropagation();
      setOver(false);
      choose(event.dataTransfer.files[0]);
    },
  };
  const button = (words: string, look?: 'primary' | 'ghost') => (
    <Button
      size={small ? 'sm' : 'md'}
      look={look}
      onClick={() => input.current?.click()}
      aria-describedby={wrong ? `${id}-wrong` : undefined}
      data-choose-file={kind}
    >
      {words}
    </Button>
  );

  return (
    <div
      data-file={file?.status ?? (going ? going.state : 'none')}
      {...(canEdit ? dropping : {})}
      className={cn(
        'flex min-w-0 flex-col gap-2',
        over && 'outline-lv-brand rounded-app-md outline-2 outline-dashed'
      )}
    >
      {canEdit ? (
        <input
          ref={input}
          type="file"
          hidden
          accept={ACCEPT[kind] || undefined}
          data-file-input={kind}
          onChange={(event) => {
            choose(event.target.files?.[0]);
            // The same file can be chosen again after it failed.
            event.target.value = '';
          }}
        />
      ) : null}
      {going ? (
        going.state === 'failed' ? (
          <div role="alert" className="flex flex-wrap items-center gap-2">
            <p className="text-lv-danger m-0 min-w-0 basis-60">{going.words}</p>
            <Button size="sm" onClick={() => uploads.again(going.id)}>
              {WORDS.again}
            </Button>
            {button(WORDS.other, 'ghost')}
          </div>
        ) : (
          <div className="flex min-w-0 flex-wrap items-center gap-3">
            <div className="min-w-40 flex-1">
              <Progress
                value={going.state === 'waiting' ? null : going.percent / 100}
                label={going.name}
                words={
                  going.state === 'waiting'
                    ? WORDS.waiting(going.name)
                    : WORDS.sending(going.name, going.percent)
                }
              />
            </div>
            <Button size="sm" onClick={() => uploads.stop(going.id)}>
              {WORDS.stop}
            </Button>
          </div>
        )
      ) : null}
      {file ? (
        <>
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
            {small ? null : (
              <span className="min-w-0 font-semibold break-words" dir="auto">
                {file.fileName}
              </span>
            )}
            {small ? null : (
              <span className="text-lv-text-2 text-app-small">
                {[
                  file.seconds ? lengthWords(file.seconds) : null,
                  file.bytes ? sizeWords(file.bytes) : null,
                ]
                  .filter(Boolean)
                  .join(', ')}
              </span>
            )}
            {file.status === 'ready' ? null : (
              <StatusChip tone={TONES[file.status]}>
                {WORDS.states[file.status]}
              </StatusChip>
            )}
          </div>
          {file.status === 'ready' ? null : (
            <p
              role="status"
              className={cn(
                'm-0',
                file.reason ? 'text-lv-danger' : 'text-lv-text-2'
              )}
            >
              {file.words}
            </p>
          )}
          {children}
        </>
      ) : missing ? (
        <p className="text-lv-danger m-0">{WORDS.missing}</p>
      ) : null}
      {canEdit && !going ? (
        <div className="flex flex-wrap items-center gap-2">
          {media && !missing
            ? button(WORDS.other, 'ghost')
            : button(
                label ?? WORDS.choose[kind],
                small ? undefined : 'primary'
              )}
          {media || small ? null : (
            <span className="text-lv-text-2 max-sm:hidden">{WORDS.drop}</span>
          )}
        </div>
      ) : null}
      {wrong ? (
        <p id={`${id}-wrong`} role="alert" className="text-lv-danger m-0">
          {WORDS.wrongKind}
        </p>
      ) : null}
    </div>
  );
}

/** A lesson's picture as the team sees it: a short link to the kept file. */
export function FilePicture({
  media,
  alt,
  className,
}: {
  media: string;
  alt: string;
  className?: string;
}) {
  const { workspaceId, files, canEdit } = useLessonPlace();
  if (!canEdit || files.get(media)?.status !== 'ready') return null;
  return (
    // Signed for a few minutes and for the team alone: nothing to prepare.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={fileAddress(workspaceId, media)}
      alt={alt}
      className={cn(
        'rounded-app-md max-h-64 max-w-full object-contain',
        className
      )}
    />
  );
}
export const fileAddress = (workspaceId: string, media: string) =>
  `/api/sites/${encodeURIComponent(workspaceId)}/courses/media/${encodeURIComponent(media)}/file`;
