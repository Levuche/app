'use client';

import {
  useRef,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { CheckIcon } from '@/components/app-icons';

/** One button in a row of options. */
export type Segment = {
  key: string;
  /** The option's name: its words, or the name of its picture or colour. */
  name: string;
  /** What the button shows instead of the name: a drawing. */
  picture?: ReactNode;
  /** The colour a swatch shows. */
  swatch?: CSSProperties;
  /** A longer name for the tooltip, as "As the section has it". */
  title?: string;
};

/**
 * A choice as a row of buttons, every option in sight (#176): a radio group
 * with one tab stop, where the arrow keys move along and pick. `kind` is
 * how each option shows: its words, a drawing, or a swatch of colour.
 */
export function Segments({
  labelledBy,
  describedBy,
  kind,
  segments,
  picked,
  onPick,
  disabled,
}: {
  labelledBy: string;
  describedBy?: string;
  kind: 'words' | 'pictures' | 'swatches';
  segments: Segment[];
  /** The key of the option picked, if any. */
  picked: string | undefined;
  onPick: (key: string) => void;
  disabled?: boolean;
}) {
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const at = segments.findIndex((segment) => segment.key === picked);
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const last = segments.length - 1;
    const from = Math.max(at, 0);
    const to =
      event.key === 'ArrowRight' || event.key === 'ArrowDown'
        ? from === last
          ? 0
          : from + 1
        : event.key === 'ArrowLeft' || event.key === 'ArrowUp'
          ? from === 0
            ? last
            : from - 1
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? last
              : -1;
    if (to < 0 || disabled) return;
    event.preventDefault();
    onPick(segments[to].key);
    buttons.current[to]?.focus();
  };
  const swatches = kind === 'swatches';
  return (
    <div
      role="radiogroup"
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      aria-disabled={disabled || undefined}
      className={
        swatches
          ? 'min-h-control flex flex-wrap items-center gap-1'
          : 'border-lv-field-border bg-lv-card rounded-tile min-h-control flex gap-0.5 border-2 p-0.5'
      }
      onKeyDown={onKeyDown}
    >
      {segments.map((segment, i) => {
        const on = i === at;
        const named = kind !== 'words' || segment.picture;
        return (
          <button
            key={segment.key}
            ref={(element) => void (buttons.current[i] = element)}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={named ? segment.name : undefined}
            title={segment.title ?? (named ? segment.name : undefined)}
            tabIndex={on || (at < 0 && i === 0) ? 0 : -1}
            disabled={disabled}
            data-option={segment.key}
            className={
              swatches
                ? `text-small grid h-10 min-w-10 cursor-pointer place-items-center rounded-full border-2 bg-transparent px-0.5 font-[inherit] font-semibold transition-colors motion-reduce:transition-none ${
                    on
                      ? 'border-lv-primary'
                      : 'hover:border-lv-link border-transparent'
                  }`
                : `rounded-tile grid min-h-8 min-w-8 flex-1 cursor-pointer place-items-center px-2 font-[inherit] font-semibold transition-colors motion-reduce:transition-none ${
                    on
                      ? 'bg-lv-primary text-lv-on-primary'
                      : 'text-lv-text-2 hover:text-lv-link bg-transparent'
                  } ${kind === 'words' && !segment.picture ? 'text-small' : ''}`
            }
            onClick={() => onPick(segment.key)}
          >
            {swatches && !segment.picture ? (
              <span
                aria-hidden
                style={segment.swatch}
                className="border-lv-border grid size-7 place-items-center rounded-full border"
              >
                {on ? <CheckIcon size={14} /> : null}
              </span>
            ) : (
              (segment.picture ?? segment.name)
            )}
          </button>
        );
      })}
    </div>
  );
}
