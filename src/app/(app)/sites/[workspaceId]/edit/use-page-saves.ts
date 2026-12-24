'use client';

import { useCallback } from 'react';
import type { PageDesign } from '@/lib/design';
import type { PageFrame } from '@/lib/page-layout';
import { useCheckedSaves } from '@/lib/use-checked-saves';
import { type EditResult, saveDesign, savePageFrame } from './actions';

/**
 * The editor's saves of the design and the page's frame (#437): each names the
 * value this screen last knew was saved, so one saved meanwhile elsewhere
 * (a teammate, another tab, an AI agent) is refused and named, not
 * overwritten.
 */

/** Saving the page's design: its look, colours and font. */
export function useDesignSave(workspaceId: string, initialDesign: PageDesign) {
  const save = useCheckedSaves({ design: initialDesign }, (_key, next, seen) =>
    saveDesign(workspaceId, next, seen)
  );
  return useCallback(
    (next: PageDesign) => save<EditResult>('design', next),
    [save]
  );
}

/** Saving how one page is laid out on bigger screens: beside or a column. */
export function useFrameSave(
  workspaceId: string,
  pageId: string,
  initialFrame: PageFrame
) {
  const save = useCheckedSaves({ frame: initialFrame }, (_key, next, seen) =>
    savePageFrame(workspaceId, pageId, next, seen ?? initialFrame)
  );
  return useCallback(
    (next: PageFrame) => save<EditResult>('frame', next),
    [save]
  );
}
