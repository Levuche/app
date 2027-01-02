'use server';

// What the course editor does with files in lessons, but for sending them
// (docs/COURSES.md, "Files"). Each asks the role (`edit`), then the switch
// (mediaFor), then the store, which sees this page's files only.
import { mediaFor } from '@/lib/course-files-here';
import type { MediaRefused } from '@/lib/courses/media-view';
import type { CourseMedia } from '@/lib/courses/course-media';
import { fromFirst } from '@/lib/site-action';
import { type SiteAccess, siteAction } from '@/lib/sites';

const how = {
  workspace: fromFirst,
  refused: (words: string): MediaRefused => ({
    ok: false,
    reason: 'not-allowed',
    words,
  }),
};

/** Runs `work` with the page's files, or answers why it can't. */
async function withFiles<T>(
  access: SiteAccess,
  work: (media: CourseMedia) => Promise<T>
): Promise<T | MediaRefused> {
  const here = await mediaFor(access);
  return here.ok ? work(here.media) : here;
}

/** A file's name, as creators and learners see it. */
export const renameMedia = siteAction(
  'edit',
  how,
  async (access, _workspaceId: string, id: string, fileName: string) =>
    withFiles(access, (media) => media.rename(id, fileName))
);

/** Deletes a file nothing shows; `in-use` says where one is shown. */
export const removeMedia = siteAction(
  'edit',
  how,
  async (access, _workspaceId: string, id: string) =>
    withFiles(access, (media) => media.remove(id))
);

/** Which second of a video is the picture shown before it plays. */
export const setPoster = siteAction(
  'edit',
  how,
  async (access, _workspaceId: string, id: string, seconds: number) =>
    withFiles(access, (media) => media.setPoster(id, seconds))
);

/** Signed addresses for the team's own look at a video. */
export const watchMedia = siteAction(
  'edit',
  { ...how, limited: false },
  async (access, _workspaceId: string, id: string) =>
    withFiles(access, (media) => media.watch(id))
);

export const readCaptions = siteAction(
  'edit',
  { ...how, limited: false },
  async (access, _workspaceId: string, id: string, trackId: string) =>
    withFiles(access, (media) => media.readCaptions(id, trackId))
);

/** VTT or SRT, typed or from a file; with `trackId`, in place of that one. */
export const saveCaptions = siteAction(
  'edit',
  how,
  async (
    access,
    _workspaceId: string,
    id: string,
    input: { language: string; text: string; trackId?: string }
  ) => withFiles(access, (media) => media.saveCaptions(id, { ...input }))
);

/** Somebody read them and says they're right. */
export const checkCaptions = siteAction(
  'edit',
  how,
  async (access, _workspaceId: string, id: string, trackId: string) =>
    withFiles(access, (media) => media.checkCaptions(id, trackId))
);

export const removeCaptions = siteAction(
  'edit',
  how,
  async (access, _workspaceId: string, id: string, trackId: string) =>
    withFiles(access, (media) => media.removeCaptions(id, trackId))
);

/** Plain words to read in place of listening. */
export const saveTranscript = siteAction(
  'edit',
  how,
  async (
    access,
    _workspaceId: string,
    id: string,
    input: { language: string; text: string }
  ) => withFiles(access, (media) => media.saveTranscript(id, { ...input }))
);

/** How much video the page keeps and shows, against its limits. */
export const videoUse = siteAction(
  'edit',
  { ...how, limited: false },
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- says how it's called
  async (access, _workspaceId: string) =>
    withFiles(access, (media) => media.videoUse())
);
