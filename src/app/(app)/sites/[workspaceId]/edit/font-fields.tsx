'use client';

import {
  SITE_TEXT_SIZES,
  type SiteFontFace,
  type SiteTextSize,
} from '@levuche/ui';
import { useId, useRef, useState } from 'react';
import { control } from '@/components/settings/parts';
import { buttonClasses } from '@/lib/button';
import {
  designBodyFont,
  designFontChoices,
  designHeadingFont,
  designHighlightFont,
  designTextSize,
  fontRoom,
  ownFontNames,
  type PageDesign,
  withBodyFont,
  withHeadingFont,
  withHighlightFont,
  withOwnFont,
  withoutOwnFont,
  withTextSize,
} from '@/lib/design';
import {
  FONT_ACCEPT,
  FONT_WEIGHTS,
  type FontWeightId,
  MAX_FONT_BYTES,
} from '@/lib/fonts';
import { megabytes } from '@/lib/pictures';

/** Sends one font file; answers the face to add, or why it wasn't kept. */
export type UploadFont = (
  file: File,
  font: { name: string; weight: FontWeightId; italic: boolean }
) => Promise<{ ok: SiteFontFace } | { error: string }>;

const legend = 'text-app-body mb-1 p-0 font-semibold';
const hint = 'text-lv-text-2 text-app-small m-0';

const SIZES: Record<SiteTextSize, { label: string; hint: string }> = {
  compact: {
    label: 'Compact',
    hint: 'A little smaller, for pages with a lot to read.',
  },
  normal: { label: 'Normal', hint: 'The size every page starts with.' },
  large: { label: 'Large', hint: 'Bigger words and headings.' },
};

const weightName = (face: SiteFontFace) =>
  face.weight === 100 && face.weightTo === 900
    ? 'Every weight'
    : (FONT_WEIGHTS.find((one) => Number(one.id) === face.weight)?.label ??
      String(face.weight));

/**
 * The Design tab's type (C11): a font for headings, one for words set apart
 * in them and one for words, from
 * the fonts devices already have or ones the creator uploads, and the size
 * of the words. Each change shows in the preview at once.
 */
export function FontFields({
  design,
  readOnly,
  upload,
  onDesign,
  named = false,
}: {
  design: PageDesign;
  readOnly: boolean;
  upload?: UploadFont;
  onDesign: (design: PageDesign) => void;
  /** Drawn under a row that already says its name (#706). */
  named?: boolean;
}) {
  const id = useId();
  const choices = designFontChoices(design);
  const listed = choices.filter((one) => !one.own);
  const own = choices.filter((one) => one.own);
  const body = designBodyFont(design);
  const heading = designHeadingFont(design);
  const highlight = designHighlightFont(design);
  const size = designTextSize(design);
  const options = (
    <>
      <optgroup label="On every device">
        {listed.map((one) => (
          <option key={one.id} value={one.id} style={{ fontFamily: one.stack }}>
            {one.label}
          </option>
        ))}
      </optgroup>
      {own.length ? (
        <optgroup label="Your fonts">
          {own.map((one) => (
            <option
              key={one.id}
              value={one.id}
              style={{ fontFamily: one.stack }}
            >
              {one.label}
            </option>
          ))}
        </optgroup>
      ) : null}
    </>
  );

  return (
    <fieldset
      disabled={readOnly}
      className="m-0 flex flex-col gap-4 border-0 p-0"
      data-design-type
    >
      <legend className={named ? 'sr-only' : `${legend} mb-3`}>
        Fonts and text size
      </legend>
      <div className="flex flex-col gap-1">
        <label htmlFor={`${id}-heading`} className="font-semibold">
          Headings
        </label>
        <select
          id={`${id}-heading`}
          className={control}
          value={heading ?? ''}
          data-font-field="heading"
          onChange={(event) =>
            onDesign(withHeadingFont(design, event.target.value || null))
          }
        >
          <option value="">Same as words</option>
          {options}
        </select>
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor={`${id}-highlight`} className="font-semibold">
          Words set apart
        </label>
        <select
          id={`${id}-highlight`}
          className={control}
          value={highlight ?? ''}
          data-font-field="highlight"
          aria-describedby={`${id}-highlight-hint`}
          onChange={(event) =>
            onDesign(withHighlightFont(design, event.target.value || null))
          }
        >
          <option value="">Same as headings</option>
          {options}
        </select>
        <p id={`${id}-highlight-hint`} className={hint}>
          The words you set apart in a heading or title.
        </p>
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor={`${id}-body`} className="font-semibold">
          Words
        </label>
        <select
          id={`${id}-body`}
          className={control}
          value={body ?? ''}
          data-font-field="body"
          onChange={(event) =>
            event.target.value &&
            onDesign(withBodyFont(design, event.target.value))
          }
        >
          {body ? null : <option value="">Levuche’s own</option>}
          {options}
        </select>
        <p className={hint}>
          Fonts on every device show at once and load nothing.
        </p>
      </div>
      <fieldset className="m-0 border-0 p-0">
        <legend className="mb-2 p-0 font-semibold">Text size</legend>
        <div className="flex flex-col gap-2">
          {SITE_TEXT_SIZES.map((one) => (
            <label key={one} className="flex cursor-pointer items-start gap-3">
              <input
                type="radio"
                name={`${id}-size`}
                value={one}
                checked={size === one}
                onChange={() => onDesign(withTextSize(design, one))}
                className="mt-0.5 size-5 shrink-0"
              />
              <span className="flex flex-col">
                <span className="font-semibold">{SIZES[one].label}</span>
                <span className={hint}>{SIZES[one].hint}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <OwnFonts
        design={design}
        readOnly={readOnly}
        upload={upload}
        onDesign={onDesign}
      />
    </fieldset>
  );
}

/** The fonts the creator uploaded, and a form to add one. */
function OwnFonts({
  design,
  readOnly,
  upload,
  onDesign,
}: {
  design: PageDesign;
  readOnly: boolean;
  upload?: UploadFont;
  onDesign: (design: PageDesign) => void;
}) {
  const id = useId();
  const file = useRef<HTMLInputElement>(null);
  const [name, setName] = useState('');
  const [weight, setWeight] = useState<FontWeightId>('400');
  const [italic, setItalic] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ error: boolean; text: string }>();
  const names = ownFontNames(design);
  const room = fontRoom(design);

  const send = async () => {
    const chosen = file.current?.files?.[0];
    if (!upload || !chosen) {
      setMessage({ error: true, text: 'Choose a font file first.' });
      return;
    }
    if (!name.trim()) {
      setMessage({ error: true, text: 'Give the font a name.' });
      return;
    }
    if (chosen.size > MAX_FONT_BYTES) {
      setMessage({
        error: true,
        text: `This font is too big. Use one under ${megabytes(MAX_FONT_BYTES)}, such as a WOFF2 file.`,
      });
      return;
    }
    setBusy(true);
    setMessage(undefined);
    const result = await upload(chosen, { name, weight, italic }).catch(() => ({
      error: 'The font couldn’t be sent. Try again.',
    }));
    setBusy(false);
    if ('error' in result) {
      setMessage({ error: true, text: result.error });
      return;
    }
    onDesign(withOwnFont(design, result.ok));
    if (file.current) file.current.value = '';
    setMessage({
      error: false,
      text: `${result.ok.family} is added. Pick it for headings or words above.`,
    });
  };

  return (
    <div className="flex flex-col gap-3" data-own-fonts>
      <div>
        <h3 className="text-app-body m-0 font-semibold">Your own fonts</h3>
        <p className={hint}>
          Upload a font you may use on the web: WOFF2 is smallest. Add a file
          for each weight and style, or one variable font for every weight.
        </p>
      </div>
      {names.length ? (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {(design.fonts ?? []).map((face) => (
            <li
              key={face.src}
              className="flex items-center justify-between gap-3"
            >
              <span style={{ fontFamily: `'${face.family}'` }}>
                <span className="font-semibold">{face.family}</span>{' '}
                <span className="text-lv-text-2 text-app-small">
                  {weightName(face)}
                  {face.style === 'italic' ? ', italic' : ''}
                </span>
              </span>
              <button
                type="button"
                className={buttonClasses('quiet')}
                disabled={readOnly}
                onClick={() => onDesign(withoutOwnFont(design, face.src))}
              >
                Remove
                <span className="sr-only">
                  {' '}
                  {face.family} {weightName(face)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {upload && room > 0 ? (
        <div className="flex flex-col gap-2">
          <label htmlFor={`${id}-file`} className="font-semibold">
            Font file
          </label>
          <input
            ref={file}
            id={`${id}-file`}
            type="file"
            accept={FONT_ACCEPT}
            disabled={readOnly || busy}
            className="text-app-small"
          />
          <label htmlFor={`${id}-name`} className="font-semibold">
            Its name
          </label>
          <input
            id={`${id}-name`}
            type="text"
            className={control}
            value={name}
            maxLength={40}
            autoComplete="off"
            placeholder="Inter Tight"
            disabled={readOnly || busy}
            onChange={(event) => setName(event.target.value)}
          />
          <label htmlFor={`${id}-weight`} className="font-semibold">
            Weight
          </label>
          <select
            id={`${id}-weight`}
            className={control}
            value={weight}
            disabled={readOnly || busy}
            onChange={(event) => setWeight(event.target.value as FontWeightId)}
          >
            {FONT_WEIGHTS.map((one) => (
              <option key={one.id} value={one.id}>
                {one.label}
              </option>
            ))}
          </select>
          <label className="flex cursor-pointer items-center gap-3">
            <input
              type="checkbox"
              checked={italic}
              disabled={readOnly || busy}
              onChange={(event) => setItalic(event.target.checked)}
              className="size-5 shrink-0"
            />
            <span>Italic</span>
          </label>
          <button
            type="button"
            className={`${buttonClasses('outline')} self-start`}
            disabled={readOnly || busy}
            onClick={send}
          >
            {busy ? 'Adding the font…' : 'Add the font'}
          </button>
        </div>
      ) : upload ? (
        <p className={hint}>
          Your page has as many font files as it can take. Remove one to add
          another.
        </p>
      ) : null}
      {message ? (
        <p
          role={message.error ? 'alert' : 'status'}
          className={
            message.error
              ? 'text-lv-danger text-app-small m-0 font-semibold'
              : hint
          }
        >
          {message.text}
        </p>
      ) : null}
    </div>
  );
}
