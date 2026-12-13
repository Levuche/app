'use client';

import { colorHex, isSafeColor } from '@levuche/ui';
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { CheckIcon } from '@/components/app-icons';
import { buttonClasses } from '@/lib/button';
import {
  FieldRow,
  asText,
  control,
  describedBy,
  fallbackOf,
  partIds,
  type ControlProps,
} from './parts';
import { InPageColours } from './swatch-theme';
import { Tip } from '@/components/app-ui/tooltip';

/** The page's own colours offered first, by their --site-* name. */
const PAGE_COLOURS = [
  { name: 'accent', label: 'Accent' },
  { name: 'band', label: 'Band' },
  { name: 'text', label: 'Text' },
  { name: 'link', label: 'Links' },
  { name: 'bg', label: 'Page background' },
] as const;

const swatchBox =
  'border-lv-line-strong rounded-app-md grid size-10 shrink-0 cursor-pointer place-items-center border p-0 transition-colors hover:border-lv-link disabled:cursor-default motion-reduce:transition-none';

/**
 * A colour (#178): a swatch showing it, then its code. The swatch opens a
 * small popover with the page's own colours, the browser's colour picker
 * and a way back to the page's colour. The label names the code box, so a
 * code can still be typed or pasted, and what is saved is the same string
 * as before: a code isSafeColor accepts, or nothing.
 */
export function ColourControl({
  field,
  value,
  onChange,
  disabled,
}: ControlProps) {
  const id = useId();
  const ids = partIds(id);
  const popover = `${id}-colours`;
  const opener = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [left, setLeft] = useState(false);
  // The page colours' codes, read from the swatches when the popover opens.
  const [pageHex, setPageHex] = useState<Record<string, string>>({});
  const fallback = asText(fallbackOf(field));
  const typed = asText(value ?? fallback);
  const hex = typed ? colorHex(typed) : null;
  const unreadable = left && typed.trim() !== '' && !isSafeColor(typed);
  const set = (next: string | undefined) => {
    setLeft(false);
    onChange(next);
  };

  // Opened, the popover sits under (or above) the swatch, inside the window, and
  // reads the page colours' codes so the one in use shows a tick.
  useEffect(() => {
    const box = panel.current;
    if (!box) return;
    const place = (event: Event) => {
      if ((event as ToggleEvent).newState !== 'open') return;
      const at = opener.current?.getBoundingClientRect();
      if (at) {
        box.style.maxHeight = '';
        const width = box.offsetWidth || 256;
        const height = box.offsetHeight || 320;
        // Under the swatch when it fits, else on whichever side has more
        // room (a phone's lower half), never past the window's edges and
        // never over the swatch: a long list scrolls inside instead.
        const roomBelow = window.innerHeight - 8 - (at.bottom + 6);
        const roomAbove = at.top - 6 - 8;
        const below = height <= roomBelow || roomBelow >= roomAbove;
        const room = Math.max(0, Math.floor(below ? roomBelow : roomAbove));
        box.style.maxHeight = `${room}px`;
        box.style.top = `${Math.round(
          below ? at.bottom + 6 : at.top - 6 - Math.min(height, room)
        )}px`;
        box.style.left = `${Math.round(
          Math.max(8, Math.min(at.left, window.innerWidth - width - 8))
        )}px`;
      }
      const codes: Record<string, string> = {};
      box.querySelectorAll<HTMLElement>('[data-page-colour]').forEach((one) => {
        const code = colorHex(getComputedStyle(one).backgroundColor);
        if (code) codes[one.dataset.pageColour as string] = code;
      });
      setPageHex(codes);
    };
    box.addEventListener('toggle', place);
    return () => box.removeEventListener('toggle', place);
  }, []);

  const close = () => panel.current?.hidePopover();
  // Escape closes the colours and gives the swatch the keyboard back.
  // (The panel is `flex` only while open: a plain `flex` class beats the
  // browser's display: none for a closed popover, so it stayed drawn.)
  const onEscape = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || !panel.current?.matches(':popover-open'))
      return;
    event.preventDefault();
    event.stopPropagation();
    close();
    opener.current?.focus();
  };
  const unsetLabel = fallback ? 'Use the default' : 'Use the page’s colour';

  return (
    <FieldRow
      id={id}
      field={field}
      labelFor={id}
      after={
        unreadable ? (
          <p
            id={ids.error}
            className="text-lv-danger text-app-small m-0 font-semibold"
          >
            That isn’t a colour code we can read. Use one like #ff6600, or pick
            a colour from the swatch.
          </p>
        ) : null
      }
    >
      <div className="flex items-center gap-2">
        <Tip>
          <button
            ref={opener}
            type="button"
            popoverTarget={popover}
            disabled={disabled}
            aria-label="Choose a colour"
            className={swatchBox}
            onKeyDown={onEscape}
          >
            {hex ? (
              <span
                aria-hidden
                className="rounded-app-md border-lv-line size-7 border"
                style={{ background: hex }}
              />
            ) : (
              <span
                aria-hidden
                className="rounded-app-md border-lv-text-2 size-7 border border-dashed"
              />
            )}
          </button>
        </Tip>
        <input
          id={id}
          type="text"
          autoComplete="off"
          spellCheck={false}
          placeholder={fallback || 'Page’s own'}
          className={`${control} font-mono`}
          value={typed}
          disabled={disabled}
          aria-describedby={unreadable ? ids.error : describedBy(id, field)}
          aria-invalid={unreadable || undefined}
          maxLength={60}
          onChange={(e) => set(e.target.value)}
          onBlur={() => setLeft(true)}
        />
      </div>
      <div
        ref={panel}
        id={popover}
        popover="auto"
        role="dialog"
        onKeyDown={onEscape}
        // Not the field's own label, so that names only the code box.
        aria-label={`Colours for ${field.label.toLowerCase()}`}
        className="bg-lv-surface text-lv-text border-lv-line rounded-app-lg shadow-app-lg inset-auto m-0 max-h-[calc(100dvh-1rem)] w-64 max-w-[calc(100vw-1rem)] flex-col gap-3 overflow-y-auto border p-3 [&:popover-open]:flex"
      >
        <InPageColours>
          <div
            role="group"
            aria-label="The page’s colours"
            className="flex flex-wrap gap-2"
          >
            {PAGE_COLOURS.map((one) => {
              const on = Boolean(hex && pageHex[one.name] === hex);
              return (
                <Tip key={one.name}>
                  <button
                    type="button"
                    data-page-colour={one.name}
                    aria-pressed={on}
                    aria-label={one.label}
                    className="border-lv-line-strong grid size-10 cursor-pointer place-items-center rounded-full border p-0"
                    style={{ background: `var(--site-${one.name})` }}
                    onClick={(event) => {
                      const code = colorHex(
                        getComputedStyle(event.currentTarget).backgroundColor
                      );
                      if (code) set(code);
                      close();
                    }}
                  >
                    {on ? (
                      <span className="bg-lv-surface text-lv-text grid size-6 place-items-center rounded-full">
                        <CheckIcon size={14} />
                      </span>
                    ) : null}
                  </button>
                </Tip>
              );
            })}
          </div>
        </InPageColours>
        <label className="min-h-app-control flex cursor-pointer items-center gap-3">
          <input
            type="color"
            value={hex ?? '#000000'}
            className="border-lv-line-strong rounded-app-md size-10 shrink-0 cursor-pointer border bg-transparent p-0.5"
            onChange={(e) => set(e.target.value)}
          />
          <span className="font-semibold">Any colour</span>
        </label>
        {value !== undefined ? (
          <button
            type="button"
            className={buttonClasses('quiet', 'w-full justify-start')}
            onClick={() => {
              set(undefined);
              close();
            }}
          >
            {unsetLabel}
          </button>
        ) : null}
      </div>
    </FieldRow>
  );
}
