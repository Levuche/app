'use client';

import {
  useRef,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { CheckIcon } from '@/components/app-icons';
import { Tip } from '@/components/app-ui/tooltip';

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
        // A row wraps onto a second line when its names don't fit the
        // panel, rather than squeezing them over each other.
        swatches
          ? 'min-h-app-control flex flex-wrap items-center gap-1'
          : 'bg-lv-surface-2 rounded-app-md min-h-app-control flex flex-wrap gap-0.5 p-0.5'
      }
      onKeyDown={onKeyDown}
    >
      {segments.map((segment, i) => {
        const on = i === at;
        const named = kind !== 'words' || segment.picture;
        return (
          <Tip
            label={segment.title ?? (named ? segment.name : undefined)}
            key={segment.key}
          >
            <button
              ref={(element) => void (buttons.current[i] = element)}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={named ? segment.name : undefined}
              tabIndex={on || (at < 0 && i === 0) ? 0 : -1}
              disabled={disabled}
              data-option={segment.key}
              className={
                swatches
                  ? `text-app-small grid h-10 min-w-10 cursor-pointer place-items-center rounded-full border bg-transparent px-0.5 font-[inherit] font-semibold transition-colors motion-reduce:transition-none ${
                      on
                        ? 'border-lv-focus ring-lv-focus/25 ring-2'
                        : 'hover:border-lv-line-strong border-transparent'
                    }`
                  : `rounded-app-sm grid min-h-7 flex-1 cursor-pointer ${segment.picture ? 'min-w-8' : 'min-w-fit whitespace-nowrap'} place-items-center border-0 px-2 font-[inherit] font-medium transition-[background-color,color] duration-(--lv-duration-fast) motion-reduce:transition-none ${
                      on
                        ? 'bg-lv-surface text-lv-text shadow-app-xs'
                        : 'text-lv-text-2 hover:text-lv-text bg-transparent'
                    } ${kind === 'words' && !segment.picture ? 'text-app-small' : ''}`
              }
              onClick={() => onPick(segment.key)}
            >
              {swatches && !segment.picture ? (
                <span
                  aria-hidden
                  style={segment.swatch}
                  className="border-lv-line grid size-7 place-items-center rounded-full border"
                >
                  {on ? <CheckIcon size={14} /> : null}
                </span>
              ) : (
                (segment.picture ?? segment.name)
              )}
            </button>
          </Tip>
        );
      })}
    </div>
  );
}
