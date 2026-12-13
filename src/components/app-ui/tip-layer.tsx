'use client';

import { useEffect, useRef, useState } from 'react';
import type { TipSide } from './tooltip';

/* Draws the tooltips that Tip asks for (./tooltip.tsx). */

type Shown = {
  text: string;
  keys: string | null;
  top: number;
  left: number;
};

const GAP = 8;
const EDGE = 8;
const DELAY = 400;
/** How long after one tooltip hides the next one shows at once. */
const WARM = 300;

function tipOf(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof Element)) return null;
  // A control drawn by another library may hold the tipped part inside it.
  const el =
    target.closest<HTMLElement>('[data-tip]') ??
    (target.matches('button, a[href], [role=button]')
      ? target.querySelector<HTMLElement>('[data-tip]')
      : null);
  if (!el || !el.dataset.tip) return null;
  // A control with words of its own shows its tooltip only while those
  // words are hidden or cut short.
  if (el.hasAttribute('data-tip-rail')) {
    const words = el.querySelector<HTMLElement>(
      '[data-rail-hide], [data-tip-words]'
    );
    if (
      words &&
      words.getBoundingClientRect().width > 1 &&
      words.scrollWidth <= words.clientWidth + 1
    )
      return null;
  }
  return el;
}

function place(el: HTMLElement, bubble: HTMLElement): Shown | null {
  const box = el.getBoundingClientRect();
  if (box.width === 0 && box.height === 0) return null;
  const tip = bubble.getBoundingClientRect();
  const w = window.innerWidth;
  const h = window.innerHeight;
  const asked = (el.dataset.tipSide as TipSide | undefined) ?? 'top';
  const fits: Record<TipSide, boolean> = {
    top: box.top - GAP - tip.height >= EDGE,
    bottom: box.bottom + GAP + tip.height <= h - EDGE,
    right: box.right + GAP + tip.width <= w - EDGE,
    left: box.left - GAP - tip.width >= EDGE,
  };
  const flip: Record<TipSide, TipSide> = {
    top: 'bottom',
    bottom: 'top',
    right: 'left',
    left: 'right',
  };
  const side: TipSide = fits[asked] || !fits[flip[asked]] ? asked : flip[asked];
  let top: number;
  let left: number;
  if (side === 'top' || side === 'bottom') {
    top = side === 'top' ? box.top - GAP - tip.height : box.bottom + GAP;
    left = box.left + box.width / 2 - tip.width / 2;
  } else {
    left = side === 'right' ? box.right + GAP : box.left - GAP - tip.width;
    top = box.top + box.height / 2 - tip.height / 2;
  }
  left = Math.min(Math.max(left, EDGE), w - EDGE - tip.width);
  top = Math.min(Math.max(top, EDGE), h - EDGE - tip.height);
  return {
    text: el.dataset.tip ?? '',
    keys: el.dataset.tipKeys ?? null,
    top: Math.round(top),
    left: Math.round(left),
  };
}

/** Draws the tooltip that is showing. Mounted once, in the root layout. */
export function TipLayer() {
  const bubble = useRef<HTMLSpanElement>(null);
  const [shown, setShown] = useState<Shown | null>(null);
  const [text, setText] = useState<{ text: string; keys: string | null }>({
    text: '',
    keys: null,
  });

  useEffect(() => {
    let current: HTMLElement | null = null;
    let timer: number | undefined;
    let hiddenAt = 0;

    const hide = () => {
      window.clearTimeout(timer);
      if (current) hiddenAt = Date.now();
      current = null;
      setShown(null);
    };
    const show = (el: HTMLElement) => {
      current = el;
      setText({ text: el.dataset.tip ?? '', keys: el.dataset.tipKeys ?? null });
      // Measure the bubble with its new words on the next frame, then place it.
      requestAnimationFrame(() => {
        if (current !== el || !bubble.current) return;
        if (!el.isConnected) return hide();
        setShown(place(el, bubble.current));
      });
    };

    const over = (event: PointerEvent) => {
      if (event.pointerType === 'touch') return;
      const el = tipOf(event.target);
      if (el === current) return;
      if (!el) {
        if (current && !current.contains(event.target as Node)) hide();
        return;
      }
      window.clearTimeout(timer);
      if (current || Date.now() - hiddenAt < WARM) {
        show(el);
      } else {
        timer = window.setTimeout(() => show(el), DELAY);
      }
    };
    const out = (event: PointerEvent) => {
      if (!current) {
        window.clearTimeout(timer);
        return;
      }
      const to = event.relatedTarget;
      if (to instanceof Node && current.contains(to)) return;
      hide();
    };
    const focus = (event: FocusEvent) => {
      const el = tipOf(event.target);
      if (!el || !el.matches(':focus-visible')) return;
      window.clearTimeout(timer);
      show(el);
    };
    const blur = () => hide();
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') hide();
    };

    document.addEventListener('pointerover', over);
    document.addEventListener('pointerout', out);
    document.addEventListener('pointerdown', hide, true);
    document.addEventListener('focusin', focus);
    document.addEventListener('focusout', blur);
    document.addEventListener('keydown', key);
    window.addEventListener('scroll', hide, true);
    window.addEventListener('resize', hide);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('pointerover', over);
      document.removeEventListener('pointerout', out);
      document.removeEventListener('pointerdown', hide, true);
      document.removeEventListener('focusin', focus);
      document.removeEventListener('focusout', blur);
      document.removeEventListener('keydown', key);
      window.removeEventListener('scroll', hide, true);
      window.removeEventListener('resize', hide);
    };
  }, []);

  return (
    <span
      ref={bubble}
      aria-hidden
      data-tip-bubble=""
      data-shown={shown ? '' : undefined}
      style={{ top: shown?.top ?? 0, left: shown?.left ?? 0 }}
      className="font-app bg-lv-tooltip text-lv-on-tooltip text-app-small rounded-app-sm shadow-app-md pointer-events-none fixed z-(--lv-z-tooltip) inline-flex max-w-72 items-center gap-1.5 px-2 py-1 opacity-0 transition-opacity duration-(--lv-duration-base) data-shown:opacity-100 motion-reduce:transition-none"
    >
      {text.text}
      {text.keys ? (
        <kbd className="font-app border-lv-on-tooltip/40 rounded-app-xs border px-1 text-[0.6875rem] leading-4">
          {text.keys}
        </kbd>
      ) : null}
    </span>
  );
}
