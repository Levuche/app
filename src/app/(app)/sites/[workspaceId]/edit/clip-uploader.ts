import type { UploadClip, UploadPicture } from '@/components/settings-fields';
import {
  CLIP_SECONDS_ALLOWED,
  isClipType,
  MAX_CLIP_BYTES,
  MAX_CLIP_SECONDS,
  type ClipType,
} from '@/lib/clips';
import { megabytes } from '@/lib/pictures';
import { startClipUpload } from './actions';

const WRONG_TYPE = 'This clip’s type can’t be used. Use an MP4 or WebM video.';
const TOO_BIG = `This clip is too big. Use one under ${megabytes(MAX_CLIP_BYTES)}.`;
const TOO_LONG = `This clip is too long. Use one of up to ${MAX_CLIP_SECONDS} seconds.`;
const UPLOAD_FAILED =
  'The clip didn’t upload. Check your connection and try again.';

/** How long to wait for the browser to open a clip before sending it anyway. */
const OPEN_MS = 10_000;

/** The longest side of the still made from a clip's first frame. */
const STILL_SIDE = 2000;

/** The clip's type: the one the browser gives, or its name's ending. */
function typeOf(file: File): ClipType | null {
  if (isClipType(file.type)) return file.type;
  if (file.type) return null;
  if (/\.(mp4|m4v)$/i.test(file.name)) return 'video/mp4';
  if (/\.webm$/i.test(file.name)) return 'video/webm';
  return null;
}

const encode = (canvas: HTMLCanvasElement) =>
  new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/jpeg', 0.85)
  );

/**
 * How long the clip plays and its first frame, as a picture, read by the
 * browser itself. Null when this browser can't open it; the server checks
 * the clip again either way. The still is null when a frame can't be drawn.
 */
async function openClip(
  file: File,
  wantStill: boolean
): Promise<{ seconds: number; still: Blob | null } | null> {
  const address = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(reject, OPEN_MS);
      video.addEventListener('loadeddata', () => {
        clearTimeout(timer);
        resolve();
      });
      video.addEventListener('error', () => {
        clearTimeout(timer);
        reject(new Error('unreadable'));
      });
      video.src = address;
    });
    let still: Blob | null = null;
    if (wantStill && video.videoWidth > 0 && video.videoHeight > 0) {
      const scale = Math.min(
        1,
        STILL_SIDE / Math.max(video.videoWidth, video.videoHeight)
      );
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
      canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
      const context = canvas.getContext('2d');
      if (context) {
        context.drawImage(video, 0, 0, canvas.width, canvas.height);
        still = await encode(canvas).catch(() => null);
      }
    }
    return { seconds: video.duration, still };
  } catch {
    return null;
  } finally {
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(address);
  }
}

/**
 * Uploads a clip for a video background (app#999): checked in the browser
 * for its type, size and length first, so a creator hears at once, then
 * sent as it is to an address the server gives for it, which reads it all
 * again. With `wantStill`, a still made from its first frame is uploaded
 * as a picture too, for the section's Picture.
 */
export function clipUploader(
  workspaceId: string,
  uploadPicture: UploadPicture
): UploadClip {
  return async (file, wantStill) => {
    const type = typeOf(file);
    if (!type) return { error: WRONG_TYPE };
    if (file.size <= 0 || file.size > MAX_CLIP_BYTES) return { error: TOO_BIG };
    const opened = await openClip(file, wantStill);
    if (
      opened &&
      Number.isFinite(opened.seconds) &&
      opened.seconds > CLIP_SECONDS_ALLOWED
    )
      return { error: TOO_LONG };

    const started = await startClipUpload(workspaceId, {
      type,
      bytes: file.size,
    });
    if ('error' in started) return { error: started.error };
    let url: string;
    try {
      const response = await fetch(started.ok.address, {
        method: 'PUT',
        body: file,
        headers: { 'Content-Type': type },
      });
      const answer = (await response.json()) as {
        url?: string;
        error?: string;
      };
      if (!answer.url) return { error: answer.error ?? UPLOAD_FAILED };
      url = answer.url;
    } catch {
      return { error: UPLOAD_FAILED };
    }

    // The clip is in; a still that doesn't upload only means the section
    // keeps its Picture empty, for the creator to add one.
    if (!opened?.still) return { url };
    const still = await uploadPicture(
      new File([opened.still], 'still.jpg', { type: 'image/jpeg' }),
      'src'
    ).catch(() => null);
    return still && 'url' in still ? { url, still: still.url } : { url };
  };
}
