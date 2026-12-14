'use client';

import { createContext, useContext, useId, useState } from 'react';
import { buttonClasses } from '@/lib/button';
import { textLimit } from '@/lib/field-limits';
import { fullLink } from '@/lib/full-link';
import {
  FieldRow,
  asText,
  control,
  describedBy,
  fallbackOf,
  type ControlProps,
} from './parts';
import { UPLOADED, UploadStatus, type UploadState } from './picture';

/**
 * Uploads a clip for a video background (app#999) and answers its
 * address, and the address of a still made from its first frame when
 * `wantStill` and the browser could make one; or why it didn't upload.
 * Given by the editor; without it, a clip is an address only.
 */
export type UploadClip = (
  file: File,
  wantStill: boolean
) => Promise<{ url: string; still?: string } | { error: string }>;

export const ClipUploads = createContext<UploadClip | null>(null);

/** A section's or layer's background clip: its `video`, beside `src`. */
export const isClipField = (path: string) =>
  /(^|\.)background\.(layers\.\d+\.)?video$/.test(path);

/**
 * A video background's clip (app#999), in one row, as a picture is: a
 * small, still view of the clip set (or an empty dashed tile), then Upload
 * (Replace once one is set) and Remove, and "Use an address" for a clip
 * kept elsewhere. A clip dropped on the row uploads too. When the section
 * has no picture yet, one made from the clip's first frame is set with it,
 * since the page shows it first and in the clip's place for visitors who
 * ask for less motion.
 */
export function ClipControl({
  field,
  value,
  onChange,
  onChangeWith,
  siblings,
  disabled,
}: ControlProps) {
  const id = useId();
  const upload = useContext(ClipUploads);
  const canUpload = Boolean(upload) && !disabled;
  const address = asText(value ?? fallbackOf(field));
  const [typing, setTyping] = useState(
    () => address !== '' && !UPLOADED.test(address)
  );
  const [dragging, setDragging] = useState(false);
  const [state, setState] = useState<UploadState>({ kind: 'idle' });
  const boxShown = !canUpload || typing;
  const boxId = `${id}-address`;
  const fileId = `${id}-file`;
  const label = field.label.toLowerCase();

  async function send(file: File | undefined) {
    if (!file || !upload) return;
    setState({ kind: 'uploading' });
    const wantStill = !asText(siblings?.src);
    const result = await upload(file, wantStill);
    if ('error' in result) {
      setState({ kind: 'error', message: result.error });
      return;
    }
    if (result.still && wantStill && onChangeWith)
      onChangeWith(result.url, { src: result.still });
    else onChange(result.url);
    setState({ kind: 'done' });
  }

  return (
    <FieldRow
      id={id}
      field={field}
      layout="stacked"
      after={
        <>
          <UploadStatus state={state} />
          <div hidden={!boxShown} className="flex flex-col gap-1.5">
            <label htmlFor={boxId} className="text-app-small font-semibold">
              {field.label} address
            </label>
            <input
              id={boxId}
              type="text"
              inputMode="url"
              autoComplete="off"
              spellCheck={false}
              placeholder="https://…"
              className={control}
              value={address}
              disabled={disabled}
              aria-describedby={describedBy(id, field)}
              maxLength={textLimit(field)}
              onChange={(e) => onChange(e.target.value)}
              onBlur={(e) => {
                const full = fullLink(e.target.value);
                if (full !== e.target.value) onChange(full);
              }}
            />
          </div>
        </>
      }
    >
      <div
        data-clip-row
        className={`rounded-app-md min-h-app-control flex flex-wrap items-center gap-2 transition-colors motion-reduce:transition-none ${dragging ? 'outline-lv-primary outline-2 outline-offset-2 outline-dashed' : ''}`}
        onDragOver={(e) => {
          if (!canUpload || !e.dataTransfer.types.includes('Files')) return;
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          if (!canUpload) return;
          e.preventDefault();
          setDragging(false);
          void send(e.dataTransfer.files[0]);
        }}
      >
        <ClipTile src={address} />
        {canUpload ? (
          <>
            <input
              id={fileId}
              type="file"
              accept="video/mp4,video/webm"
              className="peer sr-only"
              disabled={state.kind === 'uploading'}
              aria-describedby={describedBy(id, field)}
              onChange={(e) => {
                const file = e.target.files?.[0];
                // Cleared at once, so the same file can be picked again.
                e.target.value = '';
                void send(file);
              }}
            />
            <label
              htmlFor={fileId}
              className={buttonClasses(
                'outline',
                'peer-focus-visible:outline-lv-primary min-h-app-control cursor-pointer self-start peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-disabled:cursor-wait'
              )}
            >
              {address ? 'Replace' : 'Upload'}
              <span className="sr-only"> {label}</span>
            </label>
          </>
        ) : null}
        {address && !disabled ? (
          <button
            type="button"
            className={buttonClasses('quiet', 'min-h-app-control')}
            onClick={() => onChange(undefined)}
          >
            Remove<span className="sr-only"> {label}</span>
          </button>
        ) : null}
        {canUpload ? (
          <button
            type="button"
            aria-pressed={typing}
            aria-controls={boxId}
            className="text-lv-link text-app-small min-h-app-control cursor-pointer bg-transparent px-1 underline underline-offset-2"
            onClick={() => setTyping((was) => !was)}
          >
            Use an address
          </button>
        ) : null}
      </div>
    </FieldRow>
  );
}

/** A small square of the clip's first frame, never playing. */
function ClipTile({ src }: { src: string }) {
  const tile = 'rounded-app-md size-12 shrink-0 border border-lv-line-strong';
  if (!src)
    return (
      <span aria-hidden className={`${tile} border-dashed bg-transparent`} />
    );
  return (
    <video
      src={src}
      muted
      playsInline
      preload="metadata"
      aria-hidden
      tabIndex={-1}
      className={`${tile} bg-lv-surface object-cover`}
    />
  );
}
