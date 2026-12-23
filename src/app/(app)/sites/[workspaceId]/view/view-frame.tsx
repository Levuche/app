'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { SegmentedControl } from '@/components/app-ui/tabs';
import {
  VIEW_FRAME_SANDBOX,
  VIEW_SCREENS,
  type ViewScreen,
} from '@/lib/page-view';

/**
 * The page in its sandboxed frame (src/lib/page-view.ts), drawn at a real
 * phone's, tablet's or computer's width so the page lays itself out as it
 * would there, and scaled down when the screen is narrower than that. The
 * size is kept in the address (?screen=), so a reload or a version picked
 * next keeps it.
 */
export function ViewFrame({
  src,
  title,
  screen: first,
}: {
  src: string;
  title: string;
  screen: ViewScreen;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const query = useSearchParams();
  const [screen, setScreen] = useState(first);
  const box = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState<number | null>(null);
  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const measure = () => setRoom(element.clientWidth);
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(element);
    return () => watch.disconnect();
  }, []);

  const pick = (next: ViewScreen) => {
    setScreen(next);
    const search = new URLSearchParams(query.toString());
    if (next === 'phone') search.delete('screen');
    else search.set('screen', next);
    search.delete('done');
    const text = search.toString();
    router.replace(text ? `${pathname}?${text}` : pathname, { scroll: false });
  };

  const width = VIEW_SCREENS[screen].width;
  const scale = room && room < width ? room / width : 1;
  const height = 760;

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <SegmentedControl
        label="Screen size"
        value={screen}
        onChange={pick}
        options={(Object.keys(VIEW_SCREENS) as ViewScreen[]).map((key) => ({
          value: key,
          label: VIEW_SCREENS[key].label,
        }))}
        className="self-start"
      />
      <div ref={box} className="w-full min-w-0">
        <div
          data-view-box={screen}
          className="border-lv-line bg-lv-surface mx-auto overflow-hidden rounded-[20px] border"
          style={{ width: width * scale, height: height * scale }}
        >
          <iframe
            key={src}
            src={src}
            title={title}
            sandbox={VIEW_FRAME_SANDBOX}
            data-view-frame
            className="block origin-top-left border-0 bg-white"
            style={{
              width,
              height,
              transform: scale === 1 ? undefined : `scale(${scale})`,
            }}
          />
        </div>
      </div>
    </div>
  );
}

/**
 * The picker below 1024 px, where a list beside the page has no room: one
 * select, which opens what's picked at once. The screen size is kept.
 */
export function ShownSelect({
  value,
  options,
}: {
  value: string;
  options: { value: string; label: string; disabled?: boolean }[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const query = useSearchParams();
  return (
    <div className="font-app flex flex-col gap-1">
      <label htmlFor="view-show" className="text-app-label text-lv-text">
        Show
      </label>
      <select
        id="view-show"
        value={value}
        data-view-select
        onChange={(event) => {
          const search = new URLSearchParams(query.toString());
          search.delete('done');
          if (event.target.value === 'draft') search.delete('show');
          else search.set('show', event.target.value);
          const text = search.toString();
          router.push(text ? `${pathname}?${text}` : pathname);
        }}
        className="border-lv-line-strong bg-lv-surface text-lv-text rounded-app-md text-app-body focus-visible:outline-lv-focus h-10 border px-3 focus-visible:outline-2 focus-visible:outline-offset-2 pointer-coarse:h-11"
      >
        {options.map((option) => (
          <option
            key={option.value}
            value={option.value}
            disabled={option.disabled}
          >
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}
