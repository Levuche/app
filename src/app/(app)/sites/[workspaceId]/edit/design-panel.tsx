'use client';

import { colorHex, SITE_LOOK_NAMES, SITE_LOOKS } from '@levuche/ui';
import type { ReactNode } from 'react';
import { buttonClasses } from '@/lib/button';
import {
  DESIGN_FONTS,
  designColors,
  designFont,
  designPageBackground,
  GLOW_CORNERS,
  glowCorner,
  hasOwnColors,
  PAGE_BACKGROUNDS,
  type PageDesign,
  withAccent,
  withBackground,
  withFont,
  withGlowCorner,
  withLook,
  withLookColors,
  withPageBackground,
} from '@/lib/design';
import type { PageFrame } from '@/lib/page-layout';

/** A tile for one choice: a hidden radio, drawn as the whole tile. */
const tile =
  'border-lv-border bg-lv-card rounded-tile peer-checked:border-lv-primary peer-focus-visible:outline-lv-primary flex h-full cursor-pointer flex-col gap-2 border-2 p-2 transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-disabled:cursor-default';

const legend = 'text-body mb-1 p-0 font-bold';
const hint = 'text-lv-text-2 text-small m-0';

const FRAMES: { value: PageFrame; label: string; hint: string }[] = [
  {
    value: 'beside',
    label: 'Profile beside the rest',
    hint: 'Your profile stays on the left as people scroll.',
  },
  {
    value: 'column',
    label: 'One column',
    hint: 'Everything in one centred column, as on a phone.',
  },
];

/**
 * The editor's Design tab (#3): how the whole page looks, top to bottom in
 * the order people decide. A ready-made look first, then two colours, the
 * font and the layout on bigger screens. Each change shows in the preview at
 * once and saves as the draft; the editor does the saving.
 */
export function DesignPanel({
  design,
  frame,
  readOnly,
  onDesign,
  onFrame,
}: {
  design: PageDesign;
  frame: PageFrame;
  readOnly: boolean;
  onDesign: (design: PageDesign) => void;
  onFrame: (frame: PageFrame) => void;
}) {
  const colors = designColors(design);
  const font = designFont(design);
  const background = designPageBackground(design);
  const corner = glowCorner(design);

  return (
    <div className="flex flex-col gap-6" data-design-panel>
      <fieldset disabled={readOnly} className="m-0 border-0 p-0">
        <legend className={legend}>Look</legend>
        <p className={`${hint} mb-3`}>
          Start from a look. You can change its colours and font below.
        </p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {SITE_LOOK_NAMES.map((name) => {
            const look = SITE_LOOKS[name];
            const swatch = look.theme.colors ?? {};
            return (
              <label key={name} className="relative" data-look={name}>
                <input
                  type="radio"
                  name="design-look"
                  value={name}
                  checked={design.look === name}
                  onChange={() => onDesign(withLook(design, name))}
                  className="peer sr-only"
                />
                <span className={tile}>
                  <span
                    aria-hidden
                    className="flex h-16 flex-col justify-end gap-1.5 rounded-[10px] border p-2"
                    style={{
                      background: swatch.bg,
                      borderColor: swatch.border,
                      color: swatch.text,
                      fontFamily: look.theme.font,
                    }}
                  >
                    <span className="text-small leading-none font-bold">
                      Aa
                    </span>
                    <span
                      className="block h-2.5 w-12 rounded-full"
                      style={{ background: swatch.accent }}
                    />
                  </span>
                  <span className="font-semibold">{look.title}</span>
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>

      <fieldset disabled={readOnly} className="m-0 border-0 p-0">
        <legend className={legend}>Colours</legend>
        <p className={`${hint} mb-3`}>
          Words change colour on their own if they’d be hard to read.
        </p>
        <div className="flex flex-col gap-3">
          <ColorField
            id="design-accent"
            label="Buttons and links"
            value={colors.accent}
            fallback="#2563eb"
            onChange={(hex) => onDesign(withAccent(design, hex))}
          />
          <ColorField
            id="design-bg"
            label="Page background"
            value={colors.bg}
            fallback="#ffffff"
            onChange={(hex) => onDesign(withBackground(design, hex))}
          />
          {design.look && hasOwnColors(design) && !readOnly ? (
            <button
              type="button"
              className={buttonClasses('quiet', 'self-start')}
              onClick={() => onDesign(withLookColors(design))}
            >
              Use {SITE_LOOKS[design.look].title}’s colours again
            </button>
          ) : null}
        </div>
      </fieldset>

      <fieldset
        disabled={readOnly}
        className="m-0 border-0 p-0"
        data-page-backgrounds
      >
        <legend className={legend}>Background</legend>
        <p className={`${hint} mb-3`}>
          Drawn behind your sections, in your colours. Cards keep their own.
        </p>
        <div className="flex flex-col gap-2">
          {PAGE_BACKGROUNDS.map((one) => (
            <Choice
              key={one.id}
              name="design-background"
              value={one.id}
              checked={background === one.id}
              onChange={() => onDesign(withPageBackground(design, one.id))}
            >
              <span className="font-semibold">{one.label}</span>
              <span className={hint}>{one.hint}</span>
            </Choice>
          ))}
        </div>
        {corner ? (
          <fieldset className="mt-4 ml-8 border-0 p-0">
            <legend className={legend}>Where the glow starts</legend>
            <div className="flex flex-wrap gap-x-5 gap-y-2">
              {GLOW_CORNERS.map((one) => (
                <Choice
                  key={one.id}
                  name="design-glow-corner"
                  value={one.id}
                  checked={corner === one.id}
                  onChange={() => onDesign(withGlowCorner(design, one.id))}
                >
                  <span className="font-semibold">{one.label}</span>
                </Choice>
              ))}
            </div>
          </fieldset>
        ) : null}
      </fieldset>

      <fieldset disabled={readOnly} className="m-0 border-0 p-0">
        <legend className={`${legend} mb-3`}>Font</legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {DESIGN_FONTS.map((one) => (
            <label key={one.id} className="relative" data-font={one.id}>
              <input
                type="radio"
                name="design-font"
                value={one.id}
                checked={font === one.id}
                onChange={() => onDesign(withFont(design, one.id))}
                className="peer sr-only"
              />
              <span className={`${tile} items-start`}>
                <span
                  aria-hidden
                  className="text-title leading-none font-bold"
                  style={{ fontFamily: one.font }}
                >
                  Aa
                </span>
                <span className="font-semibold">{one.label}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset disabled={readOnly} className="m-0 border-0 p-0">
        <legend className={legend}>Layout on tablets and computers</legend>
        <p className={`${hint} mb-3`}>On phones, everything is one column.</p>
        <div className="flex flex-col gap-2">
          {FRAMES.map((one) => (
            <Choice
              key={one.value}
              name="design-frame"
              value={one.value}
              checked={frame === one.value}
              onChange={() => onFrame(one.value)}
            >
              <span className="font-semibold">{one.label}</span>
              <span className={hint}>{one.hint}</span>
            </Choice>
          ))}
        </div>
      </fieldset>
    </div>
  );
}

function ColorField({
  id,
  label,
  value,
  fallback,
  onChange,
}: {
  id: string;
  label: string;
  value: string | undefined;
  fallback: string;
  onChange: (hex: string) => void;
}) {
  const hex = (value && colorHex(value)) || fallback;
  return (
    <div className="flex items-center gap-3">
      <input
        id={id}
        type="color"
        value={hex}
        onChange={(event) => onChange(event.target.value)}
        className="border-lv-field-border rounded-tile size-12 shrink-0 cursor-pointer border-2 bg-transparent p-1 disabled:cursor-default"
      />
      <label htmlFor={id} className="flex flex-col">
        <span className="font-semibold">{label}</span>
        <span className="text-lv-text-2 text-small font-mono">{hex}</span>
      </label>
    </div>
  );
}

function Choice({
  name,
  value,
  checked,
  onChange,
  children,
}: {
  name: string;
  value: string;
  checked: boolean;
  onChange: () => void;
  children: ReactNode;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-3">
      <input
        type="radio"
        name={name}
        value={value}
        checked={checked}
        onChange={onChange}
        className="mt-0.5 size-5 shrink-0"
      />
      <span className="flex flex-col">{children}</span>
    </label>
  );
}
