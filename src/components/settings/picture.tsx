'use client';

import { createContext, useContext, useId, useRef, useState } from 'react';
import { buttonClasses } from '@/lib/button';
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

/**
 * A picture: its address in a box beside the label, with the upload button
 * and how the upload went under the row.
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
  return (
    <FieldRow
      id={id}
      field={field}
      labelFor={id}
      after={
        <>
          {!field.help ? (
            <p className="text-lv-text-2 text-small m-0">
              {canUpload
                ? 'Upload a picture, or paste its address, starting https://'
                : 'The picture’s address, starting https://'}
            </p>
          ) : null}
          {upload && canUpload ? (
            <PictureUpload
              name={field.name}
              label={field.label}
              upload={upload}
              onUploaded={onChange}
            />
          ) : null}
        </>
      }
    >
      <input
        id={id}
        type="text"
        inputMode="url"
        autoComplete="off"
        spellCheck={false}
        placeholder="https://…"
        className={control}
        value={asText(value ?? fallbackOf(field))}
        disabled={disabled}
        aria-describedby={describedBy(id, field)}
        maxLength={2000}
        onChange={(e) => onChange(e.target.value)}
        onBlur={(e) => {
          // "example.com/cat.jpg" becomes https://example.com/cat.jpg.
          const full = fullLink(e.target.value);
          if (full !== e.target.value) onChange(full);
        }}
      />
    </FieldRow>
  );
}

/**
 * A button that uploads a picture from the creator's device, and says how
 * it went. `name` is the field it's for, which sets how far the picture is
 * shrunk first; `label` names it on the button ("Upload picture").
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
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<
    | { kind: 'idle' }
    | { kind: 'uploading' }
    | { kind: 'done' }
    | { kind: 'error'; message: string }
  >({ kind: 'idle' });

  async function send(file: File | undefined) {
    if (!file) return;
    setState({ kind: 'uploading' });
    const result = await upload(file, name);
    if (input.current) input.current.value = '';
    if ('error' in result) setState({ kind: 'error', message: result.error });
    else {
      onUploaded(result.url);
      setState({ kind: 'done' });
    }
  }

  return (
    <div className="flex flex-col gap-1.5">
      <input
        ref={input}
        id={id}
        type="file"
        accept="image/*"
        className="peer sr-only"
        disabled={state.kind === 'uploading'}
        onChange={(e) => void send(e.target.files?.[0])}
      />
      <label
        htmlFor={id}
        className={buttonClasses(
          'outline',
          'peer-focus-visible:outline-lv-primary cursor-pointer self-start peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-disabled:cursor-wait'
        )}
      >
        Upload {label.toLowerCase()}
      </label>
      <p
        role="status"
        className={`text-small m-0 empty:hidden ${state.kind === 'error' ? 'text-lv-danger font-semibold' : 'text-lv-text-2'}`}
      >
        {state.kind === 'uploading'
          ? 'Uploading…'
          : state.kind === 'done'
            ? 'Uploaded.'
            : state.kind === 'error'
              ? state.message
              : ''}
      </p>
    </div>
  );
}
