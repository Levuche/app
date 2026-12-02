import type { UploadPicture } from '@/components/settings-fields';
import { pictureSide } from '@/lib/pictures';
import { NotAPicture, shrinkPicture } from '@/lib/shrink-picture';
import { startPictureUpload } from './actions';

const NOT_A_PICTURE =
  'This picture couldn’t be opened. Use a JPEG, PNG or WebP picture.';
const UPLOAD_FAILED =
  'The picture didn’t upload. Check your connection and try again.';

/**
 * Uploads a picture for a field (#24): shrunk in the browser to the size
 * the field shows it, then sent to an address the server gives for it.
 * `uploaded` hears the size sent once a picture is saved, for analytics.
 */
export function pictureUploader(
  workspaceId: string,
  uploaded?: (bytes: number) => void
): UploadPicture {
  return async (file, field) => {
    let picture: Blob;
    try {
      picture = await shrinkPicture(file, pictureSide(field));
    } catch (error) {
      if (error instanceof NotAPicture) return { error: NOT_A_PICTURE };
      throw error;
    }
    const started = await startPictureUpload(workspaceId, {
      type: picture.type,
      bytes: picture.size,
    });
    if ('error' in started) return { error: started.error };
    try {
      const response = await fetch(started.ok.address, {
        method: 'PUT',
        body: picture,
        headers: { 'Content-Type': picture.type },
      });
      const answer = (await response.json()) as {
        url?: string;
        error?: string;
      };
      if (answer.url) {
        uploaded?.(picture.size);
        return { url: answer.url };
      }
      return { error: answer.error ?? UPLOAD_FAILED };
    } catch {
      return { error: UPLOAD_FAILED };
    }
  };
}
