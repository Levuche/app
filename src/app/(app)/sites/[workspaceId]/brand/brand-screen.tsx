'use client';

import { schemeTheme } from '@levuche/ui';
import { useCallback, useEffect, useRef, useState } from 'react';
import { SiteSettingButton } from '@/components/site-switcher';
import { useTrackEvent } from '@/hooks/use-track-event';
import type { Block } from '@/lib/db';
import { designTheme, type DesignVersion, type PageDesign } from '@/lib/design';
import { sizeBucket } from '@/lib/editor-events';
import type { PageFrame } from '@/lib/page-layout';
import { PagePreview } from '../page-preview';
import type { EditResult } from '../edit/actions';
import { useDesignSave, useFrameSave } from '../edit/use-page-saves';
import { DesignPanel } from '../edit/design-panel';
import { pictureUploader } from '../edit/picture-uploader';
import { ReadOnlyNotice } from '@/components/role-notice';

/**
 * The Design panel's groups as cards: each top group gets a surface, a
 * border and room, its legend sits inside it, and the looks run in one row
 * on wide screens.
 */
const DESIGN_CARDS = [
  'flex flex-col',
  '[&_[data-design-panel]]:gap-4',
  '[&_[data-design-panel]>*]:bg-lv-surface [&_[data-design-panel]>*]:border-lv-line [&_[data-design-panel]>*]:rounded-app-lg [&_[data-design-panel]>*]:border [&_[data-design-panel]>*]:border-solid [&_[data-design-panel]>*]:p-4 [&_[data-design-panel]>*]:min-w-0',
  '[&_[data-design-panel]>fieldset>legend]:float-left [&_[data-design-panel]>fieldset>legend]:w-full [&_[data-design-panel]>fieldset>legend+*]:clear-both',
  'min-[90rem]:[&_[data-design-looks]]:grid-cols-6',
].join(' ');

/** How long after the last pick a design saves, as in the editor. */
const SAVE_AFTER_MS = 700;

type Saving =
  | { kind: 'idle' }
  | { kind: 'saving' }
  | { kind: 'saved' }
  | { kind: 'error'; message: string };

const SAID: Record<Exclude<Saving['kind'], 'error'>, string> = {
  idle: '',
  saving: 'Saving…',
  saved: 'Saved to your draft. It goes live when you publish.',
};

/**
 * The Brand tab's controls (#3): the logo, kept as the site's picture in
 * its settings, then the editor's own Design panel, beside a small look at
 * the page that changes as they pick. Saves the same way the editor does.
 */
export function BrandScreen({
  workspaceId,
  pageId,
  name,
  logo,
  initialFrame,
  initialDesign,
  blocks,
  readOnly,
  ownerName = null,
}: {
  workspaceId: string;
  pageId: string;
  name: string;
  logo?: string;
  initialFrame: PageFrame;
  initialDesign: PageDesign;
  blocks: Pick<Block, 'id' | 'type' | 'props'>[];
  readOnly: boolean;
  /** Who a viewer can ask to change the brand (#436). */
  ownerName?: string | null;
}) {
  const [design, setDesign] = useState(initialDesign);
  const storeDesign = useDesignSave(workspaceId, initialDesign);
  const [frame, setFrame] = useState(initialFrame);
  const storeFrame = useFrameSave(workspaceId, pageId, initialFrame);
  const [version, setVersion] = useState<DesignVersion>('light');
  const [save, setSave] = useState<Saving>({ kind: 'idle' });
  const send = useTrackEvent();
  const [upload] = useState(() =>
    pictureUploader(workspaceId, (bytes) =>
      send('picture_uploaded', { size: sizeBucket(bytes) })
    )
  );
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const waiting = useRef(initialDesign);
  const pending = useRef(0);

  const run = useCallback(async (work: Promise<EditResult>) => {
    pending.current += 1;
    setSave({ kind: 'saving' });
    try {
      const result = await work;
      if ('error' in result) setSave({ kind: 'error', message: result.error });
      else if (pending.current === 1 && !timer.current)
        setSave({ kind: 'saved' });
    } catch {
      setSave({
        kind: 'error',
        message: 'Your last change didn’t save. Check your connection.',
      });
    } finally {
      pending.current -= 1;
    }
  }, []);

  // A change still waiting to save goes out before the page is left.
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (timer.current || pending.current > 0) event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);

  // Moving on inside the app (Next, another tab) saves a pick still waiting.
  useEffect(
    () => () => {
      if (!timer.current) return;
      clearTimeout(timer.current);
      timer.current = undefined;
      void storeDesign(waiting.current);
    },
    [storeDesign]
  );

  const changeDesign = (next: PageDesign) => {
    setDesign(next);
    waiting.current = next;
    setSave({ kind: 'saving' });
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      timer.current = undefined;
      void run(storeDesign(next));
    }, SAVE_AFTER_MS);
  };

  const changeFrame = (next: PageFrame) => {
    setFrame(next);
    void run(storeFrame(next));
  };

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[minmax(0,1fr)_300px] min-[90rem]:grid-cols-[minmax(0,1fr)_340px]">
      <div className="flex min-w-0 flex-col gap-4">
        <p
          role="status"
          data-brand-saving
          className={
            save.kind === 'error'
              ? 'text-lv-danger m-0 font-semibold'
              : 'text-lv-text-2 m-0 empty:hidden'
          }
        >
          {save.kind === 'error' ? save.message : SAID[save.kind]}
        </p>
        {readOnly ? (
          <ReadOnlyNotice ownerName={ownerName} thing="the brand" />
        ) : null}

        <section
          aria-labelledby="brand-logo"
          className="bg-lv-surface border-lv-line rounded-app-lg flex flex-col gap-3 border p-4"
        >
          <h2 id="brand-logo" className="text-app-heading m-0 font-semibold">
            Logo
          </h2>
          <div className="flex flex-wrap items-center gap-3">
            {logo ? (
              // eslint-disable-next-line @next/next/no-img-element -- the site's own picture, shown small
              <img
                src={logo}
                alt="Your logo"
                className="border-lv-line rounded-app-md size-12 border object-cover"
              />
            ) : (
              <span
                aria-hidden
                className="bg-lv-surface-2 border-lv-line rounded-app-md text-app-heading flex size-12 items-center justify-center border font-semibold"
              >
                {name.trim().charAt(0).toUpperCase() || '?'}
              </span>
            )}
            <p className="text-lv-text-2 text-app-small m-0 min-w-0 flex-1 basis-48">
              {logo
                ? 'Your page’s picture, shown in its header and when it’s shared.'
                : 'No logo yet. Your page shows the first letter of its name.'}
            </p>
            {!readOnly ? (
              <SiteSettingButton tab="general">
                {logo ? 'Change logo' : 'Add a logo'}
              </SiteSettingButton>
            ) : null}
          </div>
        </section>

        {/* Each group of the Design panel in its own card, as the Brand
            board draws it (#914); the editor keeps its plain panel. */}
        <section aria-labelledby="brand-design" className={DESIGN_CARDS}>
          <h2 id="brand-design" className="sr-only">
            Look, colours and background
          </h2>
          <DesignPanel
            design={design}
            frame={frame}
            readOnly={readOnly}
            version={version}
            upload={readOnly ? undefined : upload}
            onDesign={changeDesign}
            onFrame={changeFrame}
            onVersion={setVersion}
          />
        </section>
      </div>
      <div className="sm:bg-lv-surface sm:border-lv-line sm:rounded-app-lg flex min-w-0 flex-col gap-3 sm:border sm:p-4 lg:sticky lg:top-6">
        <h2 className="text-app-heading m-0 font-semibold">
          How your page looks on a phone
        </h2>
        <PagePreview
          blocks={blocks}
          frame={frame}
          theme={schemeTheme(designTheme(design), version)}
        />
      </div>
    </div>
  );
}
