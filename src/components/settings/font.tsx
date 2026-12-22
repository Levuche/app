'use client';

import { SITE_FONTS } from '@levuche/ui';
import { createContext, useContext, useId, useState } from 'react';
import { FontPicker } from '@/components/font-picker';
import { catalogueFontOf } from '@/lib/design';
import { FieldRow, describedBy, partIds, type ControlProps } from './parts';
import { Segments } from './segments';

/**
 * What the editor knows about the page's fonts for a section's font
 * picker: the free font families the page already uses, so the picker
 * stops at the page's limit (app#1138). Left out, it counts none.
 */
export type PageFontInfo = {
  used: readonly string[];
  /** The page's own uploaded fonts, by name, for rich text (app#1151). */
  own?: readonly string[];
  /** The colour words sit on, for rich text's colour warnings. */
  fill?: string;
};

export const PageFonts = createContext<PageFontInfo | null>(null);

/**
 * Whether a setting is a section's own font or heading font, which the
 * app offers as a choice of device and free fonts (src/lib/blocks.ts).
 */
export const isSectionFontField = (
  path: string,
  field: ControlProps['field']
) =>
  (path === 'font' || path === 'headingFont') &&
  field.type === 'choice' &&
  field.options.some((option) => String(option).startsWith('g:'));

/**
 * A section's saved font as a picker choice: a device font's list as its
 * id, a free font's `g:` reference as it is; anything else as none.
 */
export function sectionFontChoice(value: unknown): string | null {
  if (typeof value !== 'string' || !value) return null;
  if (catalogueFontOf(value)) return value;
  return SITE_FONTS.find((font) => font.stack === value)?.id ?? null;
}

/** What a section saves for a picker choice: a device font as its list. */
export function sectionFontValue(choice: string | null): string | undefined {
  if (!choice) return undefined;
  if (catalogueFontOf(choice)) return choice;
  return SITE_FONTS.find((font) => font.id === choice)?.stack;
}

/**
 * A section's own font or heading font (app#1138), as the font picker:
 * device fonts and the free catalogue, with an empty choice that keeps the
 * page's font.
 */
export function FontControl({
  field,
  value,
  onChange,
  disabled,
  unsetLabel,
}: ControlProps) {
  const id = useId();
  const page = useContext(PageFonts);
  return (
    <FieldRow id={id} field={field} layout="stacked">
      <FontPicker
        label={field.label}
        value={sectionFontChoice(value)}
        used={page?.used ?? []}
        emptyLabel={
          unsetLabel ??
          (field.name === 'font'
            ? 'The page’s font'
            : 'The page’s heading font')
        }
        disabled={disabled}
        describedBy={describedBy(id, field)}
        onChange={(choice) => onChange(sectionFontValue(choice))}
      />
    </FieldRow>
  );
}

/**
 * Whether a setting is a text style's font (ui#465, app#1142): the page's
 * heading or words font, a device font by its id, or a free font. Drawn
 * as TextStyleFontControl.
 */
export const isTextStyleFontField = (field: ControlProps['field']) =>
  field.name === 'family' &&
  field.type === 'choice' &&
  field.options.includes('heading') &&
  field.options.some((option) => String(option).startsWith('g:'));

/** Which kind of font a text style's saved family is. */
export function textStyleFontKind(
  value: unknown
): '' | 'heading' | 'text' | 'other' {
  if (value === 'heading' || value === 'text') return value;
  if (typeof value !== 'string' || !value) return '';
  return catalogueFontOf(value) || SITE_FONTS.some((font) => font.id === value)
    ? 'other'
    : '';
}

/**
 * A text style's font (app#1142): as the words have it, the page's heading
 * or words font (which take the creator's uploaded fonts too), or another
 * font from the picker, device or free, which stops at the page's limit.
 */
export function TextStyleFontControl({
  field,
  value,
  onChange,
  disabled,
}: ControlProps) {
  const id = useId();
  const page = useContext(PageFonts);
  const kind = textStyleFontKind(value);
  const [another, setAnother] = useState(kind === 'other');
  const shown = kind === 'other' || (another && kind === '') ? 'other' : kind;
  return (
    <FieldRow id={id} field={field} layout="stacked">
      <div className="flex flex-col gap-2">
        <Segments
          labelledBy={partIds(id).label}
          describedBy={describedBy(id, field)}
          kind="words"
          segments={[
            { key: '', name: 'As set', title: 'As the words have it' },
            {
              key: 'heading',
              name: 'Heading',
              title: 'The page’s heading font',
            },
            { key: 'text', name: 'Words', title: 'The page’s font for words' },
            { key: 'other', name: 'Another', title: 'A device or free font' },
          ]}
          picked={shown}
          disabled={disabled}
          onPick={(key) => {
            setAnother(key === 'other');
            if (key === 'other') return;
            onChange(key || undefined);
          }}
        />
        {shown === 'other' ? (
          <FontPicker
            label={field.label}
            value={kind === 'other' ? (value as string) : null}
            used={page?.used ?? []}
            disabled={disabled}
            onChange={(choice) => onChange(choice ?? undefined)}
          />
        ) : null}
      </div>
    </FieldRow>
  );
}
