'use client';

import type { SettingField } from '@levuche/ui';
import { useId, useState } from 'react';
import { SettingsFields } from '@/components/settings-fields';
import { FieldRow, describedBy, partIds } from '@/components/settings/parts';
import { Segments } from '@/components/settings/segments';
import {
  designSizing,
  type PageDesign,
  sizingFields,
  type SizingKey,
  withSizing,
} from '@/lib/design';
import type { PageFrame } from '@/lib/page-layout';
import {
  SIZE_HELP,
  SIZE_STEPS,
  type SizeStep,
  sizeStep,
  STEP_NAMES,
  withSizeStep,
} from '@/lib/size-steps';

const WORDS = [...SIZE_STEPS, 'custom'] as const;

/**
 * The page's sizes on the Design tab (#706): Small, Medium or Large for
 * each, or Custom, which opens the slider and box with the exact pixels.
 * A size that matches no word, as one set before, opens at Custom.
 */
export function SizeFields({
  design,
  frame,
  disabled,
  onDesign,
}: {
  design: PageDesign;
  frame: PageFrame;
  disabled: boolean;
  onDesign: (design: PageDesign) => void;
}) {
  // Sizes whose Custom was pressed: open even while the number still
  // matches a word, so the slider doesn't close as it passes one.
  const [exact, setExact] = useState<readonly SizingKey[]>([]);
  return (
    <div className="flex flex-col gap-3">
      {sizingFields(design, frame).map((field) => {
        const key = field.name;
        const step = exact.includes(key)
          ? 'custom'
          : sizeStep(design, frame, key);
        return (
          <SizeField
            key={key}
            field={{ ...field, help: SIZE_HELP[key] }}
            step={step}
            value={designSizing(design)[key]}
            disabled={disabled}
            onStep={(next) => {
              setExact((now) =>
                next === 'custom'
                  ? [...now.filter((one) => one !== key), key]
                  : now.filter((one) => one !== key)
              );
              if (next !== 'custom')
                onDesign(withSizeStep(design, frame, key, next));
            }}
            onExact={(px) =>
              onDesign(withSizing(design, key, px, { typing: true }))
            }
          />
        );
      })}
    </div>
  );
}

function SizeField({
  field,
  step,
  value,
  disabled,
  onStep,
  onExact,
}: {
  field: SettingField & { name: SizingKey };
  step: SizeStep | 'custom';
  value: number | undefined;
  disabled: boolean;
  onStep: (step: SizeStep | 'custom') => void;
  onExact: (px: number | undefined) => void;
}) {
  const id = useId();
  return (
    <div data-size={field.name} data-size-step={step} className="@container">
      <FieldRow id={id} field={field} layout="stacked">
        <Segments
          labelledBy={partIds(id).label}
          describedBy={describedBy(id, field)}
          kind="words"
          segments={WORDS.map((one) => ({ key: one, name: STEP_NAMES[one] }))}
          picked={step}
          onPick={(one) => onStep(one as SizeStep | 'custom')}
          disabled={disabled}
        />
      </FieldRow>
      {step === 'custom' ? (
        <div className="mt-2">
          <SettingsFields
            fields={[
              {
                ...field,
                label: `${field.label}, exact`,
                help: undefined,
              } as SettingField,
            ]}
            values={value === undefined ? {} : { [field.name]: value }}
            disabled={disabled}
            onChange={(values) => {
              const px = values[field.name];
              onExact(typeof px === 'number' ? px : undefined);
            }}
          />
        </div>
      ) : null}
    </div>
  );
}
