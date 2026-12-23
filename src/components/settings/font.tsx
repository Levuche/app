'use client';

import { ownFontRefName, SITE_FONTS } from '@levuche/ui';
import { createContext, useContext, useId, useState } from 'react';
import { FontPicker } from '@/components/font-picker';
import { catalogueFontOf } from '@/lib/design';
import {
  ownFontRef,
  ownFontStack,
  ownFontStackName,
} from '@/lib/own-font-refs';
import { FieldRow, describedBy, partIds, type ControlProps } from './parts';
import { Segments } from './segments';

/**
 * What the editor knows about the page's fonts for a section's font
 * picker: the free font families the page already uses, so the picker
 * stops at the page's limit (app#1138). Left out, it counts none.
 */
export type PageFontInfo = {
  used: readonly string[];
  /**
   * The page's own uploaded fonts, by name: for rich text (app#1151), a
   * section's own font and a text style's font.
   */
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
 * id, a free font's `g:` reference as it is, one of the page's `own`
 * uploaded fonts (saved as its list) as its name; anything else as none.
 */
export function sectionFontChoice(
  value: unknown,
  own: readonly string[] = []
): string | null {
  if (typeof value !== 'string' || !value) return null;
  if (catalogueFontOf(value)) return value;
  const listed = SITE_FONTS.find((font) => font.stack === value)?.id;
  if (listed) return listed;
  const name = ownFontStackName(value);
  return name && own.includes(name) ? name : null;
}

/**
 * What a section saves for a picker choice: a device font or one of the
 * page's `own` fonts as its list.
 */
export function sectionFontValue(
  choice: string | null,
  own: readonly string[] = []
): string | undefined {
  if (!choice) return undefined;
  if (catalogueFontOf(choice)) return choice;
  const listed = SITE_FONTS.find((font) => font.id === choice)?.stack;
  if (listed) return listed;
  return own.includes(choice) ? ownFontStack(choice) : undefined;
}

/**
 * A section's own font or heading font (app#1138), as the font picker: the
 * page's own uploaded fonts, device fonts and the free catalogue, with an
 * empty choice that keeps the page's font.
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
  const own = page?.own ?? [];
  return (
    <FieldRow id={id} field={field} layout="stacked">
      <FontPicker
        label={field.label}
        value={sectionFontChoice(value, own)}
        own={own}
        used={page?.used ?? []}
        emptyLabel={
          unsetLabel ??
          (field.name === 'font'
            ? 'The page’s font'
            : 'The page’s heading font')
        }
        disabled={disabled}
        describedBy={describedBy(id, field)}
        onChange={(choice) => onChange(sectionFontValue(choice, own))}
      />
    </FieldRow>
  );
}

/**
 * Whether a setting is a text style's font (ui#465, app#1142): the page's
 * heading or words font, a device font by its id, a free font, or one of
 * the page's own uploaded fonts as "u:<name>". Drawn as
 * TextStyleFontControl.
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
  return catalogueFontOf(value) ||
    SITE_FONTS.some((font) => font.id === value) ||
    ownFontRefName(value)
    ? 'other'
    : '';
}

/** A text style's saved font as a picker choice: an own font as its name. */
export const textStyleFontChoice = (value: unknown): string | null =>
  typeof value === 'string' && value ? (ownFontRefName(value) ?? value) : null;

/** What a text style saves for a picker choice: an own font as "u:<name>". */
export const textStyleFontValue = (
  choice: string | null,
  own: readonly string[] = []
): string | undefined =>
  !choice ? undefined : own.includes(choice) ? ownFontRef(choice) : choice;

/**
 * A text style's font (app#1142): as the words have it, the page's heading
 * or words font, or another font from the picker: one of the creator's
 * uploaded fonts, a device font or a free one, which stops at the page's
 * limit.
 */
export function TextStyleFontControl({
  field,
  value,
  onChange,
  disabled,
}: ControlProps) {
  const id = useId();
  const page = useContext(PageFonts);
  const own = page?.own ?? [];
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
            {
              key: 'other',
              name: 'Another',
              title: 'One of your fonts, a device font or a free font',
            },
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
            value={kind === 'other' ? textStyleFontChoice(value) : null}
            own={own}
            used={page?.used ?? []}
            disabled={disabled}
            onChange={(choice) => onChange(textStyleFontValue(choice, own))}
          />
        ) : null}
      </div>
    </FieldRow>
  );
}
