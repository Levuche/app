'use client';

import { cn } from '@levuche/kit';
import { useEffect, useId, useRef, useState } from 'react';
import { Button } from '@/components/app-ui/button';
import { Checkbox } from '@/components/app-ui/choice';
import { Dialog } from '@/components/app-ui/dialog';
import { fieldBox, SelectField } from '@/components/app-ui/field';
import { StatusChip } from '@/components/app-ui/status';
import { useToast } from '@/components/app-ui/toast';
import {
  type MediaView,
  saveCaptions,
  type TrackView,
} from '@/lib/courses/builder/media';
import {
  autoCaptions,
  CAPTION_LANGUAGES,
} from '@/lib/courses/caption-languages';
import { type Cue, cuesToVtt } from '@/lib/courses/captions';
import { COURSE_WORDS } from '@/lib/courses-copy';
import {
  checkCaptions,
  readCaptions,
  removeCaptions,
} from '../../../courses/media-actions';
import { useLessonPlace } from './lesson-context';

const WORDS = COURSE_WORDS.captions;
/** Lines drawn at once: an hour of talk has a thousand. */
const PAGE = 100;

const nameOf = (language: string) =>
  CAPTION_LANGUAGES.find(
    (one) => one.code === language || language.startsWith(`${one.code}-`)
  )?.name ?? language;

/** "1:02:05", as players count. */
const timeOf = (seconds: number) => {
  const all = Math.floor(seconds);
  const two = (n: number) => String(n).padStart(2, '0');
  const [h, m, s] = [
    Math.floor(all / 3600),
    Math.floor(all / 60) % 60,
    all % 60,
  ];
  return h ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`;
};

/** Opens the captions of a video or a sound, and says when to read them. */
export function CaptionsButton({ file }: { file: MediaView }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const unread = file.tracks.some(
    (one) => one.source === 'automatic' && !one.checked
  );
  return (
    <>
      <Button
        size="sm"
        onClick={() => {
          setOpen(true);
          dialog.current?.showModal();
        }}
        data-captions-open
      >
        {WORDS.open}
      </Button>
      {unread ? (
        <StatusChip tone="fix">{WORDS.toCheck}</StatusChip>
      ) : file.tracks.length ? (
        <StatusChip tone="ok">{WORDS.checked}</StatusChip>
      ) : null}
      <Dialog
        ref={dialog}
        id={`captions-${file.id}`}
        title={WORDS.title(file.fileName)}
        detail
        onClose={() => setOpen(false)}
      >
        {open ? <CaptionsPanel file={file} /> : null}
      </Dialog>
    </>
  );
}

function CaptionsPanel({ file }: { file: MediaView }) {
  const { workspaceId, language, files } = useLessonPlace();
  const toast = useToast();
  const [reading, setReading] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [adding, setAdding] = useState(language);
  const [words, setWords] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  /** Runs one change, says why it didn't work, and reads the file again. */
  const run = async (
    name: string,
    act: () => Promise<{ ok: true } | { ok: false; words: string }>,
    done?: string
  ) => {
    setBusy(name);
    setWords(null);
    const answer = await act().catch(() => null);
    setBusy(null);
    files.look(file.id);
    if (!answer?.ok) {
      setWords(answer?.words ?? COURSE_WORDS.refused['try-again']);
      return false;
    }
    if (done) toast.show(done);
    return true;
  };
  return (
    <div className="flex min-w-0 flex-col gap-5" data-captions={file.id}>
      <p className="text-lv-text-2 m-0">{WORDS.intro}</p>
      {words ? (
        <p role="alert" className="text-lv-danger m-0">
          {words}
        </p>
      ) : null}
      {file.tracks.length ? null : (
        <p className="m-0">
          {WORDS.none}{' '}
          {file.kind !== 'video'
            ? null
            : autoCaptions(language)
              ? WORDS.coming
              : WORDS.notAuto}
        </p>
      )}
      {file.tracks.map((track) => (
        <section
          key={track.id}
          data-track={track.language}
          className="border-lv-line rounded-app-lg flex min-w-0 flex-col gap-3 border p-3"
        >
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="m-0 text-base font-semibold">
              {nameOf(track.language)}
              {track.kind === 'transcript' ? ` (${WORDS.text})` : ''}
            </h3>
            <span className="text-lv-text-2">{WORDS.by[track.source]}</span>
          </div>
          {track.kind === 'captions' ? (
            <>
              <Checkbox
                label={WORDS.check}
                hint={track.checked ? undefined : WORDS.checkHint}
                checked={track.checked}
                // What was read can't be unread; new words start over.
                disabled={track.checked || busy !== null}
                onChange={() =>
                  void run(track.id, () =>
                    checkCaptions(workspaceId, file.id, track.id)
                  )
                }
                data-captions-checked
              />
              {reading === track.id ? (
                <CuesEditor
                  key={track.id}
                  file={file}
                  track={track}
                  busy={busy !== null}
                  onSave={(text) =>
                    run(
                      track.id,
                      () =>
                        saveCaptions(workspaceId, file.id, {
                          language: track.language,
                          text,
                          trackId: track.id,
                        }),
                      WORDS.saved
                    )
                  }
                  onClose={() => setReading(null)}
                />
              ) : null}
            </>
          ) : null}
          <div className="flex flex-wrap gap-2">
            {track.kind === 'captions' && reading !== track.id ? (
              <Button
                size="sm"
                onClick={() => setReading(track.id)}
                data-captions-read
              >
                {WORDS.read}
              </Button>
            ) : null}
            <Button
              size="sm"
              look="ghost"
              disabled={busy !== null}
              onClick={() =>
                void run(
                  track.id,
                  () => removeCaptions(workspaceId, file.id, track.id),
                  WORDS.removed
                )
              }
            >
              {WORDS.remove}
            </Button>
          </div>
        </section>
      ))}
      <section className="flex min-w-0 flex-col gap-3">
        <h3 className="m-0 text-base font-semibold">{WORDS.add}</h3>
        <SelectField
          label={WORDS.language}
          value={adding}
          onChange={(event) => setAdding(event.target.value)}
        >
          {CAPTION_LANGUAGES.some((one) => one.code === adding) ? null : (
            <option value={adding}>{nameOf(adding)}</option>
          )}
          {CAPTION_LANGUAGES.map((one) => (
            <option key={one.code} value={one.code} lang={one.code}>
              {one.name}
            </option>
          ))}
        </SelectField>
        <span>
          <input
            ref={input}
            type="file"
            hidden
            accept=".vtt,.srt,text/vtt"
            data-captions-file
            onChange={(event) => {
              const chosen = event.target.files?.[0];
              event.target.value = '';
              if (!chosen) return;
              setReading(null);
              void run(
                'add',
                async () =>
                  saveCaptions(workspaceId, file.id, {
                    language: adding,
                    text: await chosen.text(),
                  }),
                WORDS.saved
              );
            }}
          />
          <Button
            loading={busy === 'add'}
            disabled={busy !== null}
            onClick={() => input.current?.click()}
          >
            {WORDS.file}
          </Button>
        </span>
      </section>
    </div>
  );
}

/** Every caption beside its time; an emptied one goes. */
function CuesEditor({
  file,
  track,
  busy,
  onSave,
  onClose,
}: {
  file: MediaView;
  track: TrackView;
  busy: boolean;
  onSave: (text: string) => Promise<boolean>;
  onClose: () => void;
}) {
  const { workspaceId } = useLessonPlace();
  const id = useId();
  const [cues, setCues] = useState<readonly Cue[] | null>(null);
  const [words, setWords] = useState<string | null>(null);
  const [shown, setShown] = useState(PAGE);
  /** What was typed, by line: a thousand boxes aren't drawn at each key. */
  const typed = useRef(new Map<number, string>());
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    let left = false;
    void readCaptions(workspaceId, file.id, track.id)
      .catch(() => null)
      .then((answer) => {
        if (left) return;
        if (answer?.ok) setCues(answer.cues);
        else setWords(answer?.words ?? COURSE_WORDS.refused['try-again']);
      });
    return () => {
      left = true;
    };
  }, [workspaceId, file.id, track.id]);
  const save = async () => {
    const next = (cues ?? [])
      .map((one, i) => ({ ...one, text: typed.current.get(i) ?? one.text }))
      .filter((one) => one.text.trim());
    if (!next.length) return setWords(WORDS.lost);
    setWords(null);
    if (await onSave(cuesToVtt(next))) {
      typed.current.clear();
      setDirty(false);
      onClose();
    }
  };
  return (
    <div className="flex min-w-0 flex-col gap-3" data-cues>
      {words ? (
        <p role="alert" className="text-lv-danger m-0">
          {words}
        </p>
      ) : null}
      {cues ? (
        <ol className="m-0 flex list-none flex-col gap-1 p-0">
          {cues.slice(0, shown).map((cue, i) => (
            <li
              key={i}
              className="flex min-w-0 items-start gap-2 [contain-intrinsic-size:auto_44px] [content-visibility:auto]"
            >
              <span
                id={`${id}-${i}`}
                className="text-lv-text-2 text-app-small w-14 shrink-0 pt-2 tabular-nums"
              >
                {timeOf(cue.start)}
              </span>
              <textarea
                aria-label={WORDS.at(timeOf(cue.start))}
                defaultValue={cue.text}
                rows={cue.text.includes('\n') ? 2 : 1}
                lang={track.language}
                dir="auto"
                maxLength={1000}
                onChange={(event) => {
                  typed.current.set(i, event.target.value);
                  if (!dirty) setDirty(true);
                }}
                className={cn(fieldBox, 'min-w-0 flex-1 resize-y py-1.5')}
              />
            </li>
          ))}
        </ol>
      ) : words ? null : (
        <p role="status" className="text-lv-text-2 m-0">
          {COURSE_WORDS.textBox.noHtml}
        </p>
      )}
      {cues && cues.length > shown ? (
        <span>
          <Button size="sm" onClick={() => setShown(shown + PAGE)}>
            {WORDS.more(Math.min(PAGE, cues.length - shown))}
          </Button>
        </span>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          look="primary"
          size="sm"
          loading={busy}
          disabled={!dirty}
          onClick={() => void save()}
          data-captions-save
        >
          {WORDS.save}
        </Button>
        <Button size="sm" look="ghost" onClick={onClose}>
          {WORDS.close}
        </Button>
        {dirty ? (
          <span role="status" className="text-lv-text-2">
            {WORDS.unsaved}
          </span>
        ) : null}
      </div>
    </div>
  );
}
