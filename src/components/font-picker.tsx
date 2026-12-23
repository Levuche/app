'use client';

import {
  catalogueFamily,
  catalogueFontFaceCss,
  FONT_CATALOGUE,
  type FontPair,
} from '@levuche/ui';
import { useId, useMemo, useRef, useState } from 'react';
import { cn } from '@levuche/kit';
import {
  FilterChip,
  SelectField,
  TabPanel,
  Tabs,
  TextField,
} from '@/components/app-ui';
import { Sheet } from '@/components/sheet';
import { WhileOpen } from '@/components/while-open';
import { buttonClasses } from '@/lib/button';
import {
  catalogueChoice,
  catalogueStack,
  choiceLabel,
  choiceStack,
  filterFonts,
  groupFonts,
  overFontLimit,
  PICKER_CATEGORIES,
  PICKER_CATEGORY_LABELS,
  PICKER_GROUP_LABELS,
  PICKER_SCRIPT_LABELS,
  PICKER_SCRIPTS,
  pickerFonts,
  pickerPairs,
  previewLanguage,
  previewWords,
  SAMPLE_LANGUAGES,
  SAMPLE_WORDS,
  type PickerCategory,
  type PickerScript,
} from '@/lib/font-picker';
import { control } from '@/components/settings/parts';

/*
 * The font picker (ui#464, part of #1135): one control wherever a font is
 * chosen. A button shows the font in use, drawn in it; it opens a side
 * sheet with two tabs. Fonts lists the creator's own uploaded fonts, the
 * free catalogue and the fonts every device has, with search, a filter by
 * kind and by language, and a preview in the creator's own words. Pairs
 * (only where a heading and a text font are chosen together) sets both in
 * one tap. Built on native radios, so arrow keys and screen readers work as
 * they do for any radio group; a pick shows in the preview at once and the
 * sheet stays open until Done.
 *
 * Free fonts load only as their row comes into view (content-visibility),
 * from fonts.levuche.page, so opening the picker doesn't fetch all of them.
 * The lists themselves are drawn only while the sheet is open: a section can
 * hold several pickers, and every key typed beside them drew every row.
 */

/** Every catalogue family's @font-face rules, for the previews. */
const PREVIEW_CSS = (() => {
  const ids = FONT_CATALOGUE.map((family) => family.id);
  const parts: string[] = [];
  // catalogueFontFaceCss takes at most a page's worth of families at once.
  for (let at = 0; at < ids.length; at += 20)
    parts.push(catalogueFontFaceCss(ids.slice(at, at + 20)));
  return parts.filter(Boolean).join('\n');
})();

export function FontPicker({
  label,
  value,
  own = [],
  emptyLabel,
  sample,
  used = [],
  disabled,
  describedBy,
  onChange,
  onPair,
}: {
  /** What the font is for, as "Headings". */
  label: string;
  /** The choice in use (font-picker.ts), or null for the empty choice. */
  value: string | null | undefined;
  /** The families of the creator's uploaded fonts. */
  own?: readonly string[];
  /** The empty choice, as "Same as words"; left out, there is none. */
  emptyLabel?: string;
  /** The creator's own words for the preview, as their page's title. */
  sample?: string;
  /** The catalogue families the page already uses, for the 20-family cap. */
  used?: readonly string[];
  disabled?: boolean;
  /** The id of a hint under the button. */
  describedBy?: string;
  onChange: (choice: string | null) => void;
  /** Set to offer the Pairs tab: sets heading and text fonts at once. */
  onPair?: (pair: FontPair) => void;
}) {
  const id = useId();
  const sheet = useRef<HTMLDialogElement>(null);
  const [tab, setTab] = useState<'fonts' | 'pairs'>('fonts');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<PickerCategory>('all');
  const [script, setScript] = useState<PickerScript>('all');
  const [words, setWords] = useState('');
  const [open, setOpen] = useState(false);

  const fonts = useMemo(() => pickerFonts(own), [own]);
  const groups = groupFonts(filterFonts(fonts, { query, category, script }));
  const shown = previewWords(script, words, sample);
  const current = choiceLabel(value, own) ?? emptyLabel ?? 'Levuche’s own';
  const stack = choiceStack(value, own);
  const atCap = (choice: string) => overFontLimit(choice, used);

  const openSheet = () => {
    setOpen(true);
    sheet.current?.showModal();
  };

  return (
    <>
      <button
        type="button"
        id={`${id}-button`}
        className={cn(control, 'flex cursor-pointer items-center text-start')}
        disabled={disabled}
        aria-haspopup="dialog"
        aria-describedby={describedBy}
        aria-label={`${label}: ${current}. Change font`}
        data-font-picker={label}
        onClick={openSheet}
      >
        <span
          className="min-w-0 flex-1 truncate"
          style={stack ? { fontFamily: stack } : undefined}
        >
          {current}
        </span>
        {/* A space, so what the button shows reads as words its name holds. */}{' '}
        <span aria-hidden className="text-lv-text-3 text-app-small ms-2">
          Change
        </span>
      </button>
      <Sheet
        ref={sheet}
        id={`${id}-sheet`}
        title={label}
        side
        onClose={() => setOpen(false)}
        foot={
          <form method="dialog">
            <button
              type="submit"
              className={buttonClasses('primary', 'w-full')}
            >
              Done
            </button>
          </form>
        }
        under={
          onPair ? (
            <Tabs
              label="Fonts or pairs"
              idBase={`${id}-tabs`}
              value={tab}
              onChange={setTab}
              options={[
                { value: 'fonts', label: 'Fonts' },
                { value: 'pairs', label: 'Pairs' },
              ]}
            />
          ) : undefined
        }
      >
        {/* The previews' fonts, only while the sheet is open. */}
        {open ? <style>{PREVIEW_CSS}</style> : null}
        <WhileOpen open={open}>
          <TabPanel
            idBase={`${id}-tabs`}
            value="fonts"
            hidden={Boolean(onPair) && tab !== 'fonts'}
          >
            <div className="flex flex-col gap-3" data-font-picker-fonts>
              <TextField
                label="Search fonts"
                type="search"
                value={query}
                autoComplete="off"
                onChange={(event) => setQuery(event.target.value)}
              />
              <div
                role="group"
                aria-label="Kind of font"
                className="flex flex-wrap gap-1.5"
              >
                {PICKER_CATEGORIES.map((one) => (
                  <FilterChip
                    key={one}
                    pressed={category === one}
                    onClick={() => setCategory(one)}
                  >
                    {PICKER_CATEGORY_LABELS[one]}
                  </FilterChip>
                ))}
              </div>
              <SelectField
                label="Letters"
                value={script}
                onChange={(event) =>
                  setScript(event.target.value as PickerScript)
                }
              >
                {PICKER_SCRIPTS.map((one) => (
                  <option key={one} value={one}>
                    {PICKER_SCRIPT_LABELS[one]}
                  </option>
                ))}
              </SelectField>
              <TextField
                label="Preview with your words"
                value={words}
                placeholder={shown}
                maxLength={60}
                autoComplete="off"
                onChange={(event) => setWords(event.target.value)}
              />
              <fieldset className="m-0 flex flex-col gap-4 border-0 p-0">
                <legend className="sr-only">{label}</legend>
                {emptyLabel ? (
                  <FontRow
                    name={`${id}-font`}
                    label={emptyLabel}
                    checked={!value}
                    onPick={() => onChange(null)}
                  />
                ) : null}
                {groups.map(({ group, fonts: listed }) => (
                  <div key={group} className="flex flex-col gap-1">
                    <h3
                      className="text-app-small text-lv-text-2 m-0 font-semibold"
                      id={`${id}-${group}`}
                    >
                      {PICKER_GROUP_LABELS[group]}
                    </h3>
                    <div
                      role="group"
                      aria-labelledby={`${id}-${group}`}
                      className="flex flex-col gap-1"
                    >
                      {listed.map((font) => (
                        <FontRow
                          key={font.choice}
                          name={`${id}-font`}
                          label={font.label}
                          stack={font.stack}
                          sample={shown}
                          checked={value === font.choice}
                          unavailable={atCap(font.choice)}
                          onPick={() => onChange(font.choice)}
                        />
                      ))}
                    </div>
                  </div>
                ))}
                {groups.length === 0 ? (
                  <p className="text-lv-text-2 m-0" role="status">
                    No font matches. Try another word or kind.
                  </p>
                ) : null}
              </fieldset>
              {fonts.some((font) => atCap(font.choice)) ? (
                <p className="text-lv-text-2 text-app-small m-0">
                  Your page uses 20 free fonts, the most a page can. Pick one it
                  already uses, or stop using one first.
                </p>
              ) : null}
            </div>
          </TabPanel>
          {onPair ? (
            <TabPanel
              idBase={`${id}-tabs`}
              value="pairs"
              hidden={tab !== 'pairs'}
            >
              <PairList
                sample={shown}
                atCap={(pair) =>
                  atCap(catalogueChoice(pair.heading)) ||
                  atCap(catalogueChoice(pair.text))
                }
                onPair={(pair) => {
                  onPair(pair);
                  sheet.current?.close();
                }}
              />
            </TabPanel>
          ) : null}
        </WhileOpen>
      </Sheet>
    </>
  );
}

/** One font in the list: a radio, its name and the preview in it. */
function FontRow({
  name,
  label,
  stack,
  sample,
  checked,
  unavailable,
  onPick,
}: {
  name: string;
  label: string;
  stack?: string;
  sample?: string;
  checked: boolean;
  unavailable?: boolean;
  onPick: () => void;
}) {
  return (
    <label
      className={cn(
        'rounded-app-md border-lv-line has-checked:border-lv-primary has-checked:bg-lv-brand-soft flex cursor-pointer items-start gap-3 border p-2.5 has-disabled:cursor-not-allowed has-disabled:opacity-50',
        // Off-screen rows aren't laid out, so their fonts don't load yet.
        '[contain-intrinsic-size:auto_4rem] [content-visibility:auto]'
      )}
      data-font-option={label}
    >
      <input
        type="radio"
        name={name}
        checked={checked}
        disabled={unavailable && !checked}
        onChange={onPick}
        className="mt-1 size-5 shrink-0"
      />
      <span className="flex min-w-0 flex-col">
        <span className="text-app-small text-lv-text-2 font-semibold">
          {label}
        </span>
        {sample ? (
          <span
            className="truncate text-lg leading-snug"
            style={stack ? { fontFamily: stack } : undefined}
            lang={previewLanguage(sample)}
            dir="auto"
          >
            {sample}
          </span>
        ) : null}
      </span>
    </label>
  );
}

/** The ready-made pairs, each shown in its own two fonts. */
function PairList({
  sample,
  atCap,
  onPair,
}: {
  sample: string;
  atCap: (pair: FontPair) => boolean;
  onPair: (pair: FontPair) => void;
}) {
  return (
    <div className="flex flex-col gap-4" data-font-picker-pairs>
      {pickerPairs().map(({ script, pairs }) => (
        <div key={script} className="flex flex-col gap-2">
          <h3 className="text-app-small text-lv-text-2 m-0 font-semibold">
            {script === 'all' ? 'Pairs' : `For ${PICKER_SCRIPT_LABELS[script]}`}
          </h3>
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {pairs.map((pair) => {
              const heading = catalogueFamily(pair.heading);
              const text = catalogueFamily(pair.text);
              if (!heading || !text) return null;
              const words =
                script === 'all' ? sample : previewWords(script, '', sample);
              return (
                <li
                  key={pair.id}
                  className="rounded-app-md border-lv-line flex flex-col gap-2 border p-3 [contain-intrinsic-size:auto_8rem] [content-visibility:auto]"
                  data-font-pair={pair.id}
                >
                  <span className="text-app-small text-lv-text-2 font-semibold">
                    {pair.name}: {heading.family} and {text.family}
                  </span>
                  <span
                    className="truncate text-2xl leading-tight font-bold"
                    style={{ fontFamily: catalogueStack(heading) }}
                    lang={previewLanguage(words)}
                    dir="auto"
                  >
                    {words}
                  </span>
                  <span
                    className="text-base leading-snug"
                    style={{ fontFamily: catalogueStack(text) }}
                    lang={
                      script === 'all' ? undefined : SAMPLE_LANGUAGES[script]
                    }
                    dir="auto"
                  >
                    {script === 'all'
                      ? 'Words in paragraphs, buttons and lists use this font.'
                      : SAMPLE_WORDS[script]}
                  </span>
                  <button
                    type="button"
                    className={buttonClasses('secondary', 'self-start')}
                    disabled={atCap(pair)}
                    onClick={() => onPair(pair)}
                  >
                    Use this pair
                    <span className="sr-only"> {pair.name}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}
