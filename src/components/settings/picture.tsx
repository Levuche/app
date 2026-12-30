'use client';

import {
  createContext,
  useContext,
  useId,
  useState,
  type ReactNode,
} from 'react';
import { PictureIcon } from '@/components/app-icons';
import { useSay } from '@/components/app-words';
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

/**
 * Uploads a picture for a field (#24) and answers its address, or why it
 * didn't upload. Given by the editor; without it, pictures are addresses
 * only.
 */
export type UploadPicture = (
  file: File,
  field: string
) => Promise<{ url: string } | { error: string }>;

export const PictureUploads = createContext<UploadPicture | null>(null);

/** A picture or clip this app uploaded, kept under /files/. */
export const UPLOADED = /\/files\/[0-9a-f-]{36}$/;

/**
 * A picture (#179), in one row: a thumbnail of the picture set (or an empty
 * dashed tile), then Upload (Replace once one is set) and Remove. A
 * picture file dropped on the row uploads too. "Use an address" shows a
 * box for creators who paste one; it starts open for a picture that
 * wasn't uploaded here, and is completed to https:// when left. Without
 * uploads (read only, or no uploader given), the box is always shown.
 */
export function PictureControl({
  field,
  value,
  onChange,
  disabled,
}: ControlProps) {
  const id = useId();
  const upload = useContext(PictureUploads);
  const canUpload = Boolean(upload) && !disabled;
  const say = useSay();
  const address = asText(value ?? fallbackOf(field));
  const [typing, setTyping] = useState(
    () => address !== '' && !UPLOADED.test(address)
  );
  const [dragging, setDragging] = useState(false);
  const sending = usePictureUpload(field.name, upload, onChange);
  const boxShown = !canUpload || typing;
  const boxId = `${id}-address`;
  const label = field.label.toLowerCase();

  return (
    <FieldRow
      id={id}
      field={field}
      layout="stacked"
      after={
        <>
          <UploadStatus state={sending.state} />
          <div hidden={!boxShown} className="flex flex-col gap-1.5">
            <label htmlFor={boxId} className="text-app-small font-semibold">
              {say('{name} address', { name: field.label })}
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
                // "example.com/cat.jpg" becomes https://example.com/cat.jpg.
                const full = fullLink(e.target.value);
                if (full !== e.target.value) onChange(full);
              }}
            />
          </div>
        </>
      }
    >
      <div
        data-picture-row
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
          void sending.send(e.dataTransfer.files[0]);
        }}
      >
        <Thumbnail src={address} />
        {upload && canUpload ? (
          <UploadButton
            sending={sending}
            describedBy={describedBy(id, field)}
            className="min-h-app-control"
          >
            {say(address ? 'Replace' : 'Upload')}
            <span className="sr-only"> {label}</span>
          </UploadButton>
        ) : null}
        {address && !disabled ? (
          <button
            type="button"
            className={buttonClasses('quiet', 'min-h-app-control')}
            onClick={() => onChange(undefined)}
          >
            {say('Remove')}
            <span className="sr-only"> {label}</span>
          </button>
        ) : null}
        {canUpload ? (
          <button
            type="button"
            // A toggle: the section's own button is the one with
            // aria-expanded.
            aria-pressed={typing}
            aria-controls={boxId}
            className="text-lv-link text-app-small min-h-app-control cursor-pointer bg-transparent px-1 underline underline-offset-2"
            onClick={() => setTyping((was) => !was)}
          >
            {say('Use an address')}
          </button>
        ) : null}
      </div>
    </FieldRow>
  );
}

/** A small square of the picture, or what stands in for it. */
function Thumbnail({ src }: { src: string }) {
  const [broken, setBroken] = useState<string | null>(null);
  const say = useSay();
  const tile = 'rounded-app-md size-12 shrink-0 border border-lv-line-strong';
  if (!src)
    return (
      <span aria-hidden className={`${tile} border-dashed bg-transparent`} />
    );
  if (broken === src)
    return (
      <span
        role="img"
        aria-label={say('Can’t show this picture')}
        title={say('Can’t show this picture')}
        className={`${tile} text-lv-text-2 grid place-items-center border-dashed`}
      >
        <PictureIcon size={20} />
      </span>
    );
  return (
    // eslint-disable-next-line @next/next/no-img-element -- the creator's own picture, shown small
    <img
      src={src}
      alt=""
      className={`${tile} bg-lv-surface object-cover`}
      onError={() => setBroken(src)}
    />
  );
}

export type UploadState =
  | { kind: 'idle' }
  | { kind: 'uploading' }
  | { kind: 'done' }
  | { kind: 'error'; message: string };

type Sending = ReturnType<typeof usePictureUpload>;

/**
 * Sends a picture from the creator's device for the field `name`, which
 * sets how far it is shrunk first, and keeps how it went.
 */
function usePictureUpload(
  name: string,
  upload: UploadPicture | null,
  onUploaded: (url: string) => void
) {
  const [state, setState] = useState<UploadState>({ kind: 'idle' });
  async function send(file: File | undefined) {
    if (!file || !upload) return;
    setState({ kind: 'uploading' });
    const result = await upload(file, name);
    if ('error' in result) setState({ kind: 'error', message: result.error });
    else {
      onUploaded(result.url);
      setState({ kind: 'done' });
    }
  }
  return { state, send };
}

/** The file box, drawn as a button: its label is the button's words. */
function UploadButton({
  sending,
  describedBy,
  className = '',
  children,
}: {
  sending: Sending;
  describedBy?: string;
  className?: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <>
      <input
        id={id}
        type="file"
        accept="image/*"
        className="peer sr-only"
        disabled={sending.state.kind === 'uploading'}
        aria-describedby={describedBy}
        onChange={(e) => {
          const file = e.target.files?.[0];
          // Cleared at once, so the same file can be picked again.
          e.target.value = '';
          void sending.send(file);
        }}
      />
      <label
        htmlFor={id}
        className={buttonClasses(
          'outline',
          `peer-focus-visible:outline-lv-primary cursor-pointer self-start peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-disabled:cursor-wait ${className}`
        )}
      >
        {children}
      </label>
    </>
  );
}

/** How an upload went, read out as it changes. */
export function UploadStatus({ state }: { state: UploadState }) {
  const say = useSay();
  return (
    <p
      role="status"
      className={`text-app-small m-0 empty:hidden ${state.kind === 'error' ? 'text-lv-danger font-semibold' : 'text-lv-text-2'}`}
    >
      {state.kind === 'uploading'
        ? say('Uploading…')
        : state.kind === 'done'
          ? say('Uploaded.')
          : state.kind === 'error'
            ? say(state.message)
            : ''}
    </p>
  );
}

/**
 * A button that uploads a picture from the creator's device, and says how
 * it went: the Design tab's page picture. `name` is the field it's for;
 * `label` names it on the button ("Upload your picture").
 */
export function PictureUpload({
  name,
  label,
  upload,
  onUploaded,
}: {
  name: string;
  label: string;
  upload: UploadPicture;
  onUploaded: (url: string) => void;
}) {
  const sending = usePictureUpload(name, upload, onUploaded);
  return (
    <div className="flex flex-col gap-1.5">
      <UploadButton sending={sending}>
        Upload {label.toLowerCase()}
      </UploadButton>
      <UploadStatus state={sending.state} />
    </div>
  );
}
