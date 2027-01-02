'use client';

import { createContext, useContext } from 'react';
import type { LessonFiles } from './use-files';

/** What every part of a lesson may need to know about where it stands. */
export interface LessonPlace {
  workspaceId: string;
  courseId: string;
  itemId: string;
  /** The course's, for captions that come by themselves. */
  language: string;
  canEdit: boolean;
  /** Free for anyone, by itself or by its section: YouTube may stand here. */
  free: boolean;
  files: LessonFiles;
  /** The course's other lessons, to link to. */
  others: readonly { id: string; title: string }[];
}
export const LessonContext = createContext<LessonPlace | null>(null);
export function useLessonPlace(): LessonPlace {
  const place = useContext(LessonContext);
  if (!place) throw new Error('Outside a lesson');
  return place;
}
