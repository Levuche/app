'use client';

import { useEffect, useRef, useState } from 'react';
import { SegmentedControl } from '@/components/app-ui/tabs';
import { useSay } from '@/components/app-words';
import {
  readScrollMessage,
  SCROLL_TO,
  SCROLLED,
  VIEW_FRAME_SANDBOX,
  VIEW_SCREENS,
  type ViewScreen,
} from '@/lib/page-view';

/** How tall each frame is, before it's scaled to fit its column. */
const FRAME_HEIGHT = 720;

type Side = 'before' | 'after';

/**
 * Before and after, on Publish (src/lib/page-view.ts): the live version on
 * the left and the draft on the right, each in its sandboxed frame, at a
 * phone's, tablet's or computer's width, scaled to fit, and scrolling
 * together. On a phone there's room for one: a Before / After switch picks
 * which. Before the first publish there's no before, so the draft shows
 * alone.
 */
export function BeforeAfter({
  before,
  after,
  beforeLabel,
  live,
  draft,
}: {
  /** The live version's frame, or null when nothing is live yet. */
  before: string | null;
  after: string;
  /** "Live now, version 3", or "Ready, version 3" while taken down. */
  beforeLabel: string;
  /**
   * Which version is live, and when the draft last changed. A frame keeps
   * its address through a publish, a discard and an undo, so each of these
   * draws its own again when it changes.
   */
  live: number | null;
  draft: string;
}) {
  const [screen, setScreen] = useState<ViewScreen>('phone');
  const [side, setSide] = useState<Side>('after');
  const frames = useRef<Record<Side, HTMLIFrameElement | null>>({
    before: null,
    after: null,
  });

  // One frame scrolled: the other goes the same share of the way down.
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const share = readScrollMessage(event.data, SCROLLED);
      if (share === null) return;
      const { before: left, after: right } = frames.current;
      const other =
        event.source === left?.contentWindow
          ? right
          : event.source === right?.contentWindow
            ? left
            : null;
      // The frame's origin is its own ("null"), so any origin may hear it;
      // all it's told is a number.
      other?.contentWindow?.postMessage({ type: SCROLL_TO, share }, '*');
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  const say = useSay();
  const width = VIEW_SCREENS[screen].width;
  const both = before !== null;

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <SegmentedControl
          label={say('Screen size')}
          value={screen}
          onChange={setScreen}
          options={(Object.keys(VIEW_SCREENS) as ViewScreen[]).map((key) => ({
            value: key,
            label: say(VIEW_SCREENS[key].label),
          }))}
        />
        {both ? (
          // One at a time where two don't fit.
          <SegmentedControl
            label={say('Before and after')}
            value={side}
            onChange={setSide}
            options={[
              { value: 'before', label: say('Before') },
              { value: 'after', label: say('After') },
            ]}
            className="sm:hidden"
          />
        ) : null}
      </div>
      <div className={both ? 'relative grid gap-3 sm:grid-cols-2' : 'grid'}>
        {both ? (
          <Pane
            key={`live ${live}`}
            label={beforeLabel}
            src={before}
            width={width}
            hidden={side !== 'before'}
            frame={(element) => (frames.current.before = element)}
            data-before
          />
        ) : null}
        <Pane
          key={`draft ${draft}`}
          label={say('Your draft')}
          src={after}
          width={width}
          hidden={both && side !== 'after'}
          frame={(element) => (frames.current.after = element)}
          data-after
        />
      </div>
    </div>
  );
}

/** One side: its label, and the page in its frame, scaled to fit. */
function Pane({
  label,
  src,
  width,
  hidden,
  frame,
  ...data
}: {
  label: string;
  src: string;
  width: number;
  /** Hidden on a phone, where the switch shows the other side. */
  hidden: boolean;
  frame: (element: HTMLIFrameElement | null) => void;
} & Record<`data-${string}`, boolean>) {
  const box = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState<number | null>(null);
  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const measure = () => setRoom(element.clientWidth || null);
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(element);
    return () => watch.disconnect();
  }, []);
  const scale = room && room < width ? room / width : 1;
  return (
    <figure
      {...data}
      // Hidden but still laid out, under the one shown, so it keeps
      // scrolling with it and is at the same place when switched to.
      className={`m-0 flex min-w-0 flex-col gap-2 ${
        hidden
          ? 'max-sm:pointer-events-none max-sm:invisible max-sm:absolute max-sm:inset-x-0 max-sm:top-0'
          : ''
      }`}
    >
      <figcaption className="text-app-label text-lv-text font-semibold">
        {label}
      </figcaption>
      <div ref={box} className="w-full min-w-0">
        <div
          className="border-lv-line bg-lv-surface mx-auto overflow-hidden rounded-[16px] border"
          style={{ width: width * scale, height: FRAME_HEIGHT * scale }}
        >
          <iframe
            ref={frame}
            src={src}
            title={`${label}, as visitors would see it`}
            sandbox={VIEW_FRAME_SANDBOX}
            className="block origin-top-left border-0 bg-white"
            style={{
              width,
              height: FRAME_HEIGHT,
              transform: scale === 1 ? undefined : `scale(${scale})`,
            }}
          />
        </div>
      </div>
    </figure>
  );
}
