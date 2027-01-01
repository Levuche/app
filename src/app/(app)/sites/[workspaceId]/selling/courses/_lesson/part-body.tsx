'use client';

import { embedFor, youtubeId } from '@levuche/ui';
import { cn } from '@levuche/kit';
import { useRef, useState } from 'react';
import { CloseIcon, EyeIcon, PlusIcon } from '@/components/app-icons';
import { Banner } from '@/components/app-ui/banner';
import { Button } from '@/components/app-ui/button';
import { Switch } from '@/components/app-ui/choice';
import {
  fieldBox,
  SelectField,
  TextArea,
  TextField,
} from '@/components/app-ui/field';
import { IconButton } from '@/components/icon-button';
import { newId } from '@/lib/courses/ids';
import { problemAt } from '@/lib/courses/builder/problems';
import type { Block, Problem } from '@/lib/courses/words';
import { COURSE_WORDS } from '@/lib/courses-copy';
import { watchMedia } from '../../../courses/media-actions';
import { CaptionsButton } from './captions';
import { FileBox, fileAddress, FilePicture } from './file-box';
import { useLessonPlace } from './lesson-context';
import { QuestionForm } from './question-form';
import { TextBox } from './text-box';

const WORDS = COURSE_WORDS.part;
type Of<Type extends Block['type']> = Extract<Block, { type: Type }>;

/** What's in one part, to write in. Its frame and its moves are the list's. */
export function PartBody({
  part,
  onChange,
  problems,
  autoFocus,
}: {
  part: Block;
  onChange: (part: Block) => void;
  /** What keeps it from being saved. */
  problems: readonly Problem[] | undefined;
  autoFocus?: boolean;
}) {
  const { canEdit, others } = useLessonPlace();
  const disabled = !canEdit;
  switch (part.type) {
    case 'text':
      return (
        <TextBox
          label={COURSE_WORDS.textBox.label}
          value={part.text}
          disabled={disabled}
          autoFocus={autoFocus}
          problem={problemAt(problems, 'text')}
          onChange={(text) => onChange({ ...part, text })}
        />
      );
    case 'video':
    case 'audio':
    case 'pdf':
    case 'file':
      return <FileParts part={part} onChange={onChange} problems={problems} />;
    case 'picture':
      return (
        <div className="flex min-w-0 flex-col gap-3">
          <FilePicture media={part.media} alt={part.alt} />
          <FileBox block={part.id} kind="picture" media={part.media} />
          {part.media ? (
            <>
              <TextField
                label={WORDS.alt}
                hint={WORDS.altHint}
                value={part.alt}
                maxLength={500}
                dir="auto"
                disabled={disabled}
                onChange={(event) =>
                  onChange({ ...part, alt: event.target.value })
                }
              />
              <TextField
                label={WORDS.caption}
                optional
                value={part.caption ?? ''}
                maxLength={500}
                dir="auto"
                disabled={disabled}
                onChange={(event) =>
                  onChange({ ...part, caption: event.target.value })
                }
              />
            </>
          ) : null}
        </div>
      );
    case 'checklist':
      return <Checklist part={part} onChange={onChange} disabled={disabled} />;
    case 'question':
      return (
        <QuestionForm
          question={part.question}
          onChange={(question) => onChange({ ...part, question })}
          problems={problems?.map((one) => ({
            ...one,
            at: one.at.replace(/^question\./, ''),
          }))}
          checkOnly
          autoFocus={autoFocus}
        />
      );
    case 'link':
      return (
        <div className="grid gap-3 sm:grid-cols-2">
          <TextField
            label={WORDS.linkText}
            value={part.text}
            maxLength={200}
            dir="auto"
            autoFocus={autoFocus}
            disabled={disabled}
            error={problemAt(problems, 'text')}
            onChange={(event) =>
              onChange({ ...part, text: event.target.value })
            }
          />
          <TextField
            label={WORDS.url}
            type="url"
            inputMode="url"
            placeholder={WORDS.urlExample}
            value={part.url}
            maxLength={2000}
            disabled={disabled}
            error={problemAt(problems, 'url')}
            onChange={(event) => onChange({ ...part, url: event.target.value })}
          />
        </div>
      );
    case 'embed':
      return (
        <EmbedPart
          part={part}
          onChange={onChange}
          problems={problems}
          autoFocus={autoFocus}
        />
      );
    case 'callout':
    case 'code_text':
      return (
        <TextArea
          label={part.type === 'callout' ? WORDS.callout : WORDS.code}
          value={part.text}
          rows={4}
          spellCheck={part.type === 'callout'}
          disabled={disabled}
          error={problemAt(problems, 'text')}
          onChange={(event) => onChange({ ...part, text: event.target.value })}
        />
      );
    case 'item_ref':
      return (
        <SelectField
          label={WORDS.lesson}
          value={others.some((one) => one.id === part.item) ? part.item : ''}
          disabled={disabled}
          onChange={(event) => onChange({ ...part, item: event.target.value })}
        >
          <option value="">{WORDS.pick}</option>
          {others.map((one) => (
            <option key={one.id} value={one.id}>
              {one.title}
            </option>
          ))}
        </SelectField>
      );
    default:
      return <p className="text-lv-text-2 m-0">{WORDS.unknown}</p>;
  }
}

/** A video, a sound, a PDF or another file, with its own answers. */
function FileParts({
  part,
  onChange,
  problems,
}: {
  part: Of<'video' | 'audio' | 'pdf' | 'file'>;
  onChange: (part: Block) => void;
  problems: readonly Problem[] | undefined;
}) {
  const { workspaceId, canEdit, files } = useLessonPlace();
  const disabled = !canEdit;
  const file = files.get(part.media);
  const ready = file?.status === 'ready';
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <FileBox block={part.id} kind={part.type} media={part.media}>
        {canEdit && file ? (
          <div className="flex min-w-0 flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {ready && part.type === 'video' ? (
                <WatchButton media={part.media} />
              ) : ready ? (
                <a
                  href={fileAddress(workspaceId, part.media)}
                  target="_blank"
                  rel="noreferrer"
                  className="text-lv-link inline-flex min-h-8 items-center pointer-coarse:min-h-11"
                >
                  {WORDS.open}
                </a>
              ) : null}
              {part.type === 'video' || part.type === 'audio' ? (
                <CaptionsButton file={file} />
              ) : null}
            </div>
          </div>
        ) : null}
      </FileBox>
      {part.media ? (
        <div className="flex min-w-0 flex-col gap-3">
          {part.type === 'file' ? (
            <TextField
              label={WORDS.fileName}
              optional
              placeholder={file?.fileName}
              value={part.name ?? ''}
              maxLength={200}
              dir="auto"
              disabled={disabled}
              error={problemAt(problems, 'name')}
              onChange={(event) =>
                onChange({ ...part, name: event.target.value || undefined })
              }
            />
          ) : (
            <TextField
              label={WORDS.title}
              hint={WORDS.titleHint}
              optional
              value={part.title ?? ''}
              maxLength={200}
              dir="auto"
              disabled={disabled}
              error={problemAt(problems, 'title')}
              onChange={(event) =>
                onChange({ ...part, title: event.target.value })
              }
            />
          )}
          {part.type === 'file' ? null : (
            <Switch
              label={WORDS.download}
              checked={part.download ?? false}
              disabled={disabled}
              onChange={(event) =>
                onChange({ ...part, download: event.target.checked })
              }
            />
          )}
          {part.type === 'video' ? (
            <Switch
              label={WORDS.skip}
              hint={WORDS.skipHint}
              checked={part.allow_skip ?? true}
              disabled={disabled}
              onChange={(event) =>
                onChange({ ...part, allow_skip: event.target.checked })
              }
            />
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** The team's own look at a video, with an address that works for hours. */
function WatchButton({ media }: { media: string }) {
  const { workspaceId } = useLessonPlace();
  const [links, setLinks] = useState<{ stream: string; poster: string } | null>(
    null
  );
  const [busy, setBusy] = useState(false);
  const [words, setWords] = useState<string | null>(null);
  const look = async () => {
    if (links) return setLinks(null);
    setBusy(true);
    const answer = await watchMedia(workspaceId, media).catch(() => null);
    setBusy(false);
    if (!answer?.ok)
      return setWords(answer?.words ?? COURSE_WORDS.refused['try-again']);
    setWords(null);
    setLinks({ stream: answer.stream, poster: answer.poster });
  };
  return (
    <>
      <Button size="sm" loading={busy} onClick={() => void look()}>
        <EyeIcon size={16} />
        {links ? WORDS.watchClose : WORDS.watch}
      </Button>
      {words ? (
        <p role="alert" className="text-lv-danger m-0 basis-full">
          {words}
        </p>
      ) : null}
      {links ? <Film {...links} /> : null}
    </>
  );
}

function Film({ stream, poster }: { stream: string; poster: string }) {
  const [plays] = useState(
    () =>
      document
        .createElement('video')
        .canPlayType('application/vnd.apple.mpegurl') !== ''
  );
  return (
    <div className="flex basis-full flex-col gap-1">
      {plays ? (
        // Its captions are read and changed in their own sheet.
        <video
          controls
          playsInline
          src={stream}
          poster={poster}
          className="rounded-app-md max-h-96 w-full bg-black"
        />
      ) : (
        <>
          {/* Signed for the team alone: nothing to prepare. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={poster}
            alt=""
            className="rounded-app-md max-h-64 w-fit max-w-full"
          />
          <p className="text-lv-text-2 m-0">{WORDS.watchElse}</p>
        </>
      )}
    </div>
  );
}

function Checklist({
  part,
  onChange,
  disabled,
}: {
  part: Of<'checklist'>;
  onChange: (part: Block) => void;
  disabled: boolean;
}) {
  const list = useRef<HTMLUListElement>(null);
  const { items } = part;
  const focus = (at: number) =>
    requestAnimationFrame(() =>
      list.current?.querySelectorAll('input')[at]?.focus()
    );
  const addAfter = (at: number) => {
    onChange({
      ...part,
      items: [
        ...items.slice(0, at + 1),
        { id: newId(), text: '' },
        ...items.slice(at + 1),
      ],
    });
    focus(at + 1);
  };
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <ul ref={list} className="m-0 flex list-none flex-col gap-2 p-0">
        {items.map((line, i) => (
          <li key={line.id} className="flex min-w-0 items-center gap-1">
            <span
              aria-hidden
              className="border-lv-line-strong rounded-app-xs me-1 size-4 shrink-0 border"
            />
            <input
              aria-label={WORDS.line(i + 1)}
              value={line.text}
              maxLength={500}
              dir="auto"
              disabled={disabled}
              onChange={(event) =>
                onChange({
                  ...part,
                  items: items.map((one) =>
                    one.id === line.id
                      ? { ...one, text: event.target.value }
                      : one
                  ),
                })
              }
              onKeyDown={(event) => {
                if (event.key !== 'Enter' || event.nativeEvent.isComposing)
                  return;
                event.preventDefault();
                if (line.text.trim() && items.length < 100) addAfter(i);
              }}
              className={cn(fieldBox, 'min-w-0 flex-1')}
            />
            <IconButton
              label={WORDS.removeLine(i + 1)}
              icon={<CloseIcon size={16} />}
              disabled={disabled || items.length === 1}
              onClick={() => {
                onChange({
                  ...part,
                  items: items.filter((one) => one.id !== line.id),
                });
                focus(Math.max(0, i - 1));
              }}
            />
          </li>
        ))}
      </ul>
      {disabled || items.length >= 100 ? null : (
        <span>
          <Button size="sm" onClick={() => addAfter(items.length - 1)}>
            <PlusIcon size={16} />
            {WORDS.addLine}
          </Button>
        </span>
      )}
    </div>
  );
}

/** What another site may show inside a lesson; YouTube only in a free one. */
function EmbedPart({
  part,
  onChange,
  problems,
  autoFocus,
}: {
  part: Of<'embed'>;
  onChange: (part: Block) => void;
  problems: readonly Problem[] | undefined;
  autoFocus?: boolean;
}) {
  const { canEdit, free } = useLessonPlace();
  const url = part.url.trim();
  const found = url ? embedFor(url, { youtubeId }) : null;
  const youtube = found?.service === 'youtube';
  return (
    <div className="flex min-w-0 flex-col gap-3" data-embed={found?.service}>
      <TextField
        label={WORDS.embedUrl}
        hint={WORDS.embedHint}
        type="url"
        inputMode="url"
        placeholder={WORDS.urlExample}
        value={part.url}
        maxLength={2000}
        autoFocus={autoFocus}
        disabled={!canEdit}
        error={
          problemAt(problems, 'url') ??
          (url && !found && URL.canParse(url) ? WORDS.embedUnknown : undefined)
        }
        onChange={(event) => onChange({ ...part, url: event.target.value })}
      />
      {youtube ? (
        free ? (
          <p className="text-lv-text-2 m-0">{WORDS.youtube.free}</p>
        ) : (
          <div data-youtube-not-free>
            <Banner tone="warn" title={WORDS.youtube.title}>
              {WORDS.youtube.body}
            </Banner>
          </div>
        )
      ) : null}
      <TextField
        label={WORDS.embedTitle}
        optional
        value={part.title ?? ''}
        maxLength={200}
        dir="auto"
        disabled={!canEdit}
        onChange={(event) => onChange({ ...part, title: event.target.value })}
      />
    </div>
  );
}
