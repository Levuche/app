'use client';

import { useCallback } from 'react';
import type { PageDesign } from '@/lib/design';
import { useCheckedSaves } from '@/lib/use-checked-saves';
import { type EditResult, saveDesign } from './actions';

/**
 * Saving the page's design (#437), shared by the editor's Design panel and
 * the Brand screen: each save names the design this screen last knew was
 * saved, so one saved meanwhile elsewhere is refused, not overwritten.
 */
export function useDesignSave(workspaceId: string, initialDesign: PageDesign) {
  const save = useCheckedSaves({ design: initialDesign }, (_key, next, seen) =>
    saveDesign(workspaceId, next, seen)
  );
  return useCallback(
    (next: PageDesign) => save<EditResult>('design', next),
    [save]
  );
}
