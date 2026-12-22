'use client';

import {
  MAX_CATALOGUE_FONTS,
  SITE_TEXT_SIZES,
  type FontPair,
  type SiteFontFace,
  type SiteTextSize,
} from '@levuche/ui';
import { useId, useRef, useState } from 'react';
import { FontPicker } from '@/components/font-picker';
import { control } from '@/components/settings/parts';
import { buttonClasses } from '@/lib/button';
import {
  designBodyFont,
  designCatalogueFonts,
  designHeadingFont,
  designHighlightFont,
  designTextSize,
  fontRoom,
  ownFontNames,
  PAGE_LANGUAGE_CHOICES,
  pageLanguage,
  withLanguage,
  type PageDesign,
  withBodyFont,
  withFontPair,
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
import { pageFontWarnings } from '@/lib/style-checks';

/**
 * Sends one font file, once the creator ticked that they may use it on the
 * web; answers the face to add, or why it wasn't kept. The name, weight and
 * style come from the file (app#1146) unless given here.
 */
export type UploadFont = (
  file: File,
  font: { name?: string; weight?: FontWeightId; italic?: boolean }
) => Promise<{ ok: SiteFontFace } | { error: string }>;

const legend = 'text-app-body mb-1 p-0 font-semibold';

/**
 * The line under a font that lacks the page language's letters (ui#471),
 * written as the editor's other warnings (settings-fields.tsx FieldNote).
 */
function ScriptWarning({ id, text }: { id: string; text?: string }) {
  if (!text) return null;
  return (
    <p
      id={id}
      data-setting-note="warning"
      data-font-script-warning=""
      className="text-app-small text-lv-text m-0"
    >
      <strong>Check: </strong>
      {text}
    </p>
  );
}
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
  face.weightTo !== undefined && face.weightTo !== face.weight
    ? face.weight === 100 && face.weightTo === 900
      ? 'Every weight'
      : `Weights ${face.weight} to ${face.weightTo}`
    : (FONT_WEIGHTS.find((one) => Number(one.id) === face.weight)?.label ??
      String(face.weight));

/**
 * The Design tab's type (C11): a font for headings, one for words set apart
 * in them and one for words, each from the font picker (app#1138): the
 * fonts devices already have, the free catalogue or ones the creator
 * uploads, with ready-made pairs for headings and words. Then the size of
 * the words. Each change shows in the preview at once.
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
  const own = ownFontNames(design);
  const used = designCatalogueFonts(design);
  const body = designBodyFont(design);
  const heading = designHeadingFont(design);
  const highlight = designHighlightFont(design);
  const size = designTextSize(design);
  const pair = (one: FontPair) => onDesign(withFontPair(design, one));
  const scripts = pageFontWarnings(design);
  const warned = (field: keyof typeof scripts, ...ids: string[]) =>
    [...ids, ...(scripts[field] ? [`${id}-${field}-script`] : [])].join(' ') ||
    undefined;

  return (
    <fieldset
      disabled={readOnly}
      className="m-0 flex flex-col gap-4 border-0 p-0"
      data-design-type
    >
      <legend className={named ? 'sr-only' : `${legend} mb-3`}>
        Fonts and text size
      </legend>
      <div className="flex flex-col gap-1" data-page-language>
        <label htmlFor={`${id}-language`} className="font-semibold">
          Page language
        </label>
        <select
          id={`${id}-language`}
          className={control}
          value={pageLanguage(design)}
          aria-describedby={`${id}-language-hint`}
          onChange={(event) =>
            onDesign(withLanguage(design, event.target.value))
          }
        >
          {PAGE_LANGUAGE_CHOICES.some(
            (one) => one.tag === pageLanguage(design)
          ) ? null : (
            <option value={pageLanguage(design)}>{pageLanguage(design)}</option>
          )}
          {PAGE_LANGUAGE_CHOICES.map((one) => (
            <option key={one.tag} value={one.tag}>
              {one.label}
            </option>
          ))}
        </select>
        <p id={`${id}-language-hint`} className={hint}>
          The language your words are in. Screen readers read them in it, and a
          page in Arabic or Urdu reads right to left.
        </p>
      </div>
      <div className="flex flex-col gap-1" data-font-field="heading">
        <span className="font-semibold" aria-hidden>
          Headings
        </span>
        <FontPicker
          label="Headings"
          value={heading}
          own={own}
          used={used}
          emptyLabel="Same as words"
          disabled={readOnly}
          describedBy={warned('heading')}
          onChange={(choice) => onDesign(withHeadingFont(design, choice))}
          onPair={pair}
        />
        <ScriptWarning id={`${id}-heading-script`} text={scripts.heading} />
      </div>
      <div className="flex flex-col gap-1" data-font-field="highlight">
        <span className="font-semibold" aria-hidden>
          Words set apart
        </span>
        <FontPicker
          label="Words set apart"
          value={highlight}
          own={own}
          used={used}
          emptyLabel="Same as headings"
          disabled={readOnly}
          describedBy={warned('highlight', `${id}-highlight-hint`)}
          onChange={(choice) => onDesign(withHighlightFont(design, choice))}
        />
        <p id={`${id}-highlight-hint`} className={hint}>
          The words you set apart in a heading or title.
        </p>
        <ScriptWarning id={`${id}-highlight-script`} text={scripts.highlight} />
      </div>
      <div className="flex flex-col gap-1" data-font-field="body">
        <span className="font-semibold" aria-hidden>
          Words
        </span>
        <FontPicker
          label="Words"
          value={body}
          own={own}
          used={used}
          disabled={readOnly}
          describedBy={warned('body', `${id}-body-hint`)}
          onChange={(choice) =>
            choice && onDesign(withBodyFont(design, choice))
          }
          onPair={pair}
        />
        <p id={`${id}-body-hint`} className={hint}>
          Fonts on every device show at once and load nothing. Free fonts load
          from Levuche, up to {MAX_CATALOGUE_FONTS} on a page.
        </p>
        <ScriptWarning id={`${id}-body-script`} text={scripts.body} />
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
  const [weight, setWeight] = useState<FontWeightId | 'file'>('file');
  const [style, setStyle] = useState<'file' | 'normal' | 'italic'>('file');
  const [licence, setLicence] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ error: boolean; text: string }>();
  const names = ownFontNames(design);
  const room = fontRoom(design);

  const send = async () => {
    const chosen = [...(file.current?.files ?? [])];
    if (!upload || !chosen.length) {
      setMessage({ error: true, text: 'Choose a font file first.' });
      return;
    }
    if (!licence) {
      setMessage({
        error: true,
        text: 'Tick that you may use this font on a web page first.',
      });
      return;
    }
    if (chosen.length > room) {
      setMessage({
        error: true,
        text: `Your page has room for ${room} more font file${room === 1 ? '' : 's'}. Choose fewer.`,
      });
      return;
    }
    const big = chosen.find((one) => one.size > MAX_FONT_BYTES);
    if (big) {
      setMessage({
        error: true,
        text: `${big.name} is too big. Use one under ${megabytes(MAX_FONT_BYTES)}, such as a WOFF2 file.`,
      });
      return;
    }
    setBusy(true);
    setMessage(undefined);
    // Several files are one family's weights and styles, so each keeps what
    // it says about itself; only the name, if typed, is the same for all.
    const one = chosen.length === 1;
    let next = design;
    const added: string[] = [];
    for (const each of chosen) {
      const result = await upload(each, {
        name,
        ...(one && weight !== 'file' ? { weight } : {}),
        ...(one && style !== 'file' ? { italic: style === 'italic' } : {}),
      }).catch(() => ({ error: 'The font couldn’t be sent. Try again.' }));
      if ('error' in result) {
        setBusy(false);
        if (added.length) onDesign(next);
        setMessage({
          error: true,
          text: one ? result.error : `${each.name}: ${result.error}`,
        });
        return;
      }
      next = withOwnFont(next, result.ok);
      added.push(`${result.ok.family} ${weightName(result.ok)}`);
    }
    setBusy(false);
    onDesign(next);
    if (file.current) file.current.value = '';
    setMessage({
      error: false,
      text: `${added.join(', ')} ${added.length === 1 ? 'is' : 'are'} added. Pick ${added.length === 1 ? 'it' : 'them'} for headings or words above.`,
    });
  };

  return (
    <div className="flex flex-col gap-3" data-own-fonts>
      <div>
        <h3 className="text-app-body m-0 font-semibold">Your own fonts</h3>
        <p className={hint}>
          Upload a font you may use on the web: WOFF2 is smallest. Choose a file
          for each weight and style, or one variable font for every weight. Its
          name, weight and style are read from the file.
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
            Font files
          </label>
          <input
            ref={file}
            id={`${id}-file`}
            type="file"
            multiple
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
            placeholder="The name in the file"
            aria-describedby={`${id}-name-hint`}
            disabled={readOnly || busy}
            onChange={(event) => setName(event.target.value)}
          />
          <p id={`${id}-name-hint`} className={hint}>
            Leave it empty to use the name the font gives itself.
          </p>
          <label htmlFor={`${id}-weight`} className="font-semibold">
            Weight
          </label>
          <select
            id={`${id}-weight`}
            className={control}
            value={weight}
            disabled={readOnly || busy}
            onChange={(event) =>
              setWeight(event.target.value as FontWeightId | 'file')
            }
          >
            <option value="file">As the file says</option>
            {FONT_WEIGHTS.map((one) => (
              <option key={one.id} value={one.id}>
                {one.label}
              </option>
            ))}
          </select>
          <label htmlFor={`${id}-style`} className="font-semibold">
            Style
          </label>
          <select
            id={`${id}-style`}
            className={control}
            value={style}
            disabled={readOnly || busy}
            onChange={(event) =>
              setStyle(event.target.value as 'file' | 'normal' | 'italic')
            }
          >
            <option value="file">As the file says</option>
            <option value="normal">Upright</option>
            <option value="italic">Italic</option>
          </select>
          <p className={hint}>
            With several files, each keeps the weight and style it says.
          </p>
          <label className="flex cursor-pointer items-start gap-3">
            <input
              type="checkbox"
              checked={licence}
              disabled={readOnly || busy}
              onChange={(event) => setLicence(event.target.checked)}
              className="mt-0.5 size-5 shrink-0"
              data-font-licence
            />
            <span>
              I may use this font on a web page. Its licence allows it, or I
              made it.
            </span>
          </label>
          <button
            type="button"
            className={`${buttonClasses('outline')} self-start`}
            disabled={readOnly || busy}
            onClick={send}
          >
            {busy ? 'Adding…' : 'Add the font'}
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
