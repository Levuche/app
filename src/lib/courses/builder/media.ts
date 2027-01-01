/*
 * The one door from the course screens to files in lessons: uploads, their
 * state and captions (docs/COURSES.md, "Files").
 */
export type {
  MediaRefused,
  MediaStatus,
  MediaView,
  TrackView,
} from '@/lib/courses/media-view';
export {
  askAgain,
  listMedia,
  mediaStatus,
  stillOnItsWay,
  uploadMedia,
} from '@/lib/courses/media-upload';
export { ACCEPT, MAX_BYTES } from '@/lib/courses/media-limits';
export { saveCaptions } from '@/app/(app)/sites/[workspaceId]/courses/media-actions';
