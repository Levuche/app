'use client';

import { SITE_FONTS } from '@levuche/ui';
import { createContext, useContext, useId } from 'react';
import { FontPicker } from '@/components/font-picker';
import { catalogueFontOf } from '@/lib/design';
import { FieldRow, describedBy, type ControlProps } from './parts';

/**
 * What the editor knows about the page's fonts for a section's font
 * picker: the free font families the page already uses, so the picker
 * stops at the page's limit (app#1138). Left out, it counts none.
 */
export type PageFontInfo = { used: readonly string[] };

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
