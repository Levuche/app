'use client';

import { exampleTheme, type Example } from '@levuche/ui';
import { useEffect, useRef, useState } from 'react';
import { onDemand } from '@/components/on-demand';

/**
 * The page itself, with every section's drawing: loaded with the first
 * picture that comes near the screen. Without it the box stays empty.
 */
const ExampleDrawing = onDemand<{ example: Example }>(
  () =>
    import('./example-drawing').then(
      (module) => module.ExampleDrawing,
      () => () => null
    ),
  () => null
);

/** The phone width an example is drawn at, as the overview's preview. */
const PHONE_WIDTH = 390;

/**
 * One of levuche.com's example pages (#172), drawn at a phone's width and
 * scaled into a `width` by `height` box, so it reads like a small screenshot.
 * It's only a picture: inert and hidden from screen readers, so whatever
 * holds it names the example. Drawn once it comes near the screen, so a
 * list of them doesn't slow the page; pictures come from levuche.com.
 */
export function ExampleThumb({
  example,
  width,
  height,
}: {
  example: Example;
  width: number;
  height: number;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const watch = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setNear(true);
          watch.disconnect();
        }
      },
      { rootMargin: '400px' }
    );
    watch.observe(element);
    return () => watch.disconnect();
  }, []);
  const scale = width / PHONE_WIDTH;
  const theme = exampleTheme(example);
  return (
    <div
      ref={box}
      aria-hidden
      inert
      data-example-thumb
      className="border-lv-line relative shrink-0 overflow-hidden rounded-[18px] border text-base"
      style={{
        width: width + 4,
        height: height + 4,
        background: theme.colors?.bg,
      }}
    >
      {near ? (
        <div
          className="origin-top-left"
          style={{
            width: PHONE_WIDTH,
            height: height / scale,
            transform: `scale(${scale})`,
          }}
        >
          <ExampleDrawing example={example} />
        </div>
      ) : null}
    </div>
  );
}
