/*
 * What a creator does with files in lessons: start an upload, say it's sent,
 * look, name, remove, and work on captions. The routes and actions under
 * sites/[workspaceId]/courses ask the role and the switch, then call this;
 * tests call it with both databases and stand-ins.
 *
 * A video goes from the browser straight to its host and everything else
 * straight to our private bucket, so no file passes through the app.
 */
import { presignR2Put, type R2Signer } from '../r2-presign.ts';
import { readPicture, stripPictureData } from '../pictures.ts';
import { automaticLanguage, captionTag } from './caption-languages.ts';
import {
  bytesOf,
  cleanTranscript,
  type Cue,
  cuesToVtt,
  readCues,
} from './captions.ts';
import { type CheckParts, checkFile, type Scan } from './file-check.ts';
import { HEAD_BYTES, typeOf } from './file-types.ts';
import { isId, newId } from './ids.ts';
import { type LearningEnv, learningDb, orTryAgain } from './learning-db.ts';
import { learningJobs } from './learning-jobs.ts';
import {
  MAX_BYTES,
  MAX_PICTURE_SIDE,
  MAX_TEXT_BYTES,
  MAX_VIDEO_SECONDS,
  UPLOADS_PER_HOUR,
} from './media-limits.ts';
import {
  courseFileKey,
  courseTrackKey,
  courseUploadKey,
  type Media,
  mediaJobs,
  mediaStore,
  type Track,
  tracksOf,
} from './media-store.ts';
import {
  type FailReason,
  type MediaRefused,
  type MediaView,
  refuse,
  type TrackView,
  type UploadWay,
  viewOf,
} from './media-view.ts';
import { HostDown, type VideoHost, type WatchLinks } from './video/host.ts';
import { deleteRemoved } from './media-night.ts';
import { syncVideo, uploadKey } from './video-sync.ts';
import { limitsOf, measure, type VideoUse, yearFrom } from './video-use.ts';
import { MEDIA_KINDS, type MediaKind, type TrackKind } from './words.ts';

/** The queue courses-checker/ takes files off. */
export interface FileQueue {
  send(message: { id: string }): Promise<unknown>;
}

/** How files are checked here: by the checker, or by a test's stand-in. */
export type Checker = { queue: FileQueue } | { scan: Scan };

export interface MediaParts extends CheckParts {
  env: LearningEnv;
  workspaceId: string;
  siteId: string;
  /** Who does it: a Buildbase user id. */
  by: string;
  /** The app's own address. */
  appUrl: string;
  host: VideoHost | null;
  signer: R2Signer | null;
  /** Null: nobody checks files here, so none is taken. */
  checker: Checker | null;
}

/** How long the browser may take to start sending a file. */
const START_MINUTES = 60;
/**
 * The most the app takes itself where the Worker has no R2 keys to sign an
 * address with: a computer, or a test.
 */
export const HERE_BYTES = 25_000_000;

type Done<T = object> = ({ ok: true } & T) | MediaRefused;
export type MediaAnswer = Done<{ media: MediaView }>;

const trackView = (track: Track): TrackView => ({
  id: track.id,
  kind: track.kind === 'transcript' ? 'transcript' : 'captions',
  language: track.language,
  source: track.source,
  checked: track.checkedAt !== null,
  isDefault: track.isDefault,
});
const read = (body: ReadableStream) =>
  new Response(body).arrayBuffer().then((all) => new Uint8Array(all));

export function courseMedia(parts: MediaParts) {
  const { db, bucket, clock, workspaceId, host, signer, checker } = parts;
  const store = mediaStore(db, { workspaceId }, clock);
  const jobs = mediaJobs(db, clock);
  const now = () => (clock ? clock() : new Date());

  const views = async (media: Media[]) => {
    const tracks = await tracksOf(
      db,
      media.map((one) => one.id)
    );
    return media.map((one) => viewOf(one, tracks));
  };
  /** The file as it is now. */
  const answer = async (id: string): Promise<MediaAnswer> => {
    const media = await mine(id);
    return media
      ? { ok: true, media: (await views([media]))[0] }
      : refuse('gone');
  };
  const mine = async (id: unknown) =>
    typeof id === 'string' && isId(id) ? store.get(id) : null;

  /** Asks the video's host, and says so when it doesn't answer. */
  async function asking<T>(
    what: string,
    work: () => Promise<T>
  ): Promise<{ value: T } | null> {
    try {
      return { value: await work() };
    } catch (error) {
      if (!(error instanceof HostDown)) throw error;
      console.error(
        JSON.stringify({
          message: `Course video: ${what}`,
          error: error.message,
        })
      );
      return null;
    }
  }

  async function spent(): Promise<{ all: VideoUse; known: boolean }> {
    const [limits, stored, watched] = await Promise.all([
      limitsOf(db, parts.siteId),
      store.stored(),
      orTryAgain(() =>
        learningJobs(learningDb(parts.env)).playedSince(
          parts.siteId,
          yearFrom(now())
        )
      ),
    ]);
    return {
      all: measure(stored.seconds, watched.ok ? watched.value : 0, limits),
      known: watched.ok,
    };
  }

  /**
   * Why there is no room for a file, the ones on their way counted; null
   * when there is. Without `beside` it asks whether it's over already.
   */
  async function noRoom(
    kind: MediaKind,
    beside?: { bytes: number; seconds: number }
  ) {
    const limits = await limitsOf(db, parts.siteId);
    const stored = await store.stored();
    if (kind !== 'video')
      return stored.bytes + (beside?.bytes ?? 0) > limits.fileBytes
        ? 'files-full'
        : null;
    const most = limits.storedMinutes * 60;
    // One that doesn't say how long it is needs some room at least.
    const more = beside ? Math.max(1, beside.seconds) : 0;
    return stored.seconds + more > most ? 'video-full' : null;
  }

  async function start(input: {
    kind?: unknown;
    fileName?: unknown;
    bytes?: unknown;
    seconds?: unknown;
    language?: unknown;
  }): Promise<Done<{ media: MediaView; upload: UploadWay }>> {
    const kind = MEDIA_KINDS.find((one) => one === input.kind);
    if (!kind || typeof input.fileName !== 'string') return refuse('bad-value');
    const bytes = input.bytes;
    if (bytes === 0) return refuse('empty', kind);
    if (typeof bytes !== 'number' || !Number.isSafeInteger(bytes) || bytes < 0)
      return refuse('bad-value', kind);
    if (bytes > MAX_BYTES[kind]) return refuse('too-big', kind);
    const seconds =
      typeof input.seconds === 'number' &&
      Number.isFinite(input.seconds) &&
      input.seconds > 0
        ? Math.round(input.seconds)
        : null;
    if (kind === 'video') {
      if (!host) return refuse('not-set-up', kind);
      if (seconds !== null && seconds > MAX_VIDEO_SECONDS)
        return refuse('too-long', kind);
      const { all } = await spent();
      if (all.watched.level === 'full') return refuse('watch-full', kind);
    } else if (!checker || (!signer && bytes > HERE_BYTES))
      return refuse('not-set-up', kind);
    const hourAgo = new Date(now().getTime() - 60 * 60_000).toISOString();
    if ((await store.startedSince(hourAgo)) >= UPLOADS_PER_HOUR)
      return refuse('busy', kind);
    const full = await noRoom(kind, { bytes, seconds: seconds ?? 0 });
    if (full) return refuse(full, kind);

    const id = newId();
    const added = await store.add({
      id,
      kind,
      store: kind === 'video' ? host!.name : 'r2',
      // A name of its own until the host gave the upload one.
      storeKey: kind === 'video' ? uploadKey(`none-${id}`) : courseFileKey(id),
      fileName: input.fileName,
      bytes,
      seconds,
      by: parts.by,
    });
    if (!added) return refuse('no-seller', kind);
    // Two at once both found room: look again with both counted.
    const over = await noRoom(kind);
    if (over) {
      await forgetNew(id);
      return refuse(over, kind);
    }
    let upload: UploadWay;
    if (kind === 'video') {
      const language = typeof input.language === 'string' ? input.language : '';
      const made = await asking('an upload could not start', () =>
        host!.startUpload({
          mediaId: id,
          origin: new URL(parts.appUrl).origin,
          captions: automaticLanguage(language),
        })
      );
      if (!made) {
        await forgetNew(id);
        return refuse('try-again', kind);
      }
      await jobs.update(id, {
        storeKey: uploadKey(made.value.uploadId),
        state: 'uploading',
      });
      upload = {
        how: 'parts',
        url: made.value.url,
        partBytes: made.value.partBytes,
      };
    } else
      upload = {
        how: 'whole',
        url: signer
          ? await presignR2Put(
              signer,
              courseUploadKey(id),
              bytes,
              START_MINUTES * 60
            )
          : `/api/sites/${workspaceId}/courses/media/${id}`,
      };
    const started = await answer(id);
    return started.ok ? { ...started, upload } : started;
  }

  /** A row nothing was sent for. */
  async function forgetNew(id: string) {
    await store.remove(id);
    await jobs.forget([id]);
  }

  /** The bytes themselves, only where no address can be signed. */
  async function receive(id: unknown, sent: Uint8Array): Promise<MediaAnswer> {
    const media = await mine(id);
    if (!media || media.store !== 'r2') return refuse('gone');
    if (signer) return refuse('bad-value');
    if (media.state !== 'waiting') return answer(media.id);
    if (sent.length !== media.bytes) return failed(media, 'wrong-size');
    await bucket.put(courseUploadKey(media.id), sent);
    return arrived(media);
  }

  async function failed(media: Media, failReason: FailReason) {
    const moved = await jobs.update(media.id, { state: 'failed', failReason }, [
      'waiting',
    ]);
    if (moved) await bucket.delete(courseUploadKey(media.id));
    return answer(media.id);
  }

  /** A file of ours is here: is it what was promised, and what is it? */
  async function arrived(media: Media): Promise<MediaAnswer> {
    if (media.kind === 'video' || media.kind === 'unknown')
      return refuse('bad-value');
    if (media.state !== 'waiting') return answer(media.id);
    const key = courseUploadKey(media.id);
    const file = await bucket.get(
      key,
      media.kind === 'picture'
        ? undefined
        : { range: { offset: 0, length: HEAD_BYTES } }
    );
    if (!file?.body) return refuse('not-ready', media.kind);
    if (file.size !== media.bytes) {
      await file.body.cancel();
      return failed(media, 'wrong-size');
    }
    const head = await read(file.body);
    const mime = typeOf(media.kind, head, media.fileName);
    if (!mime) return failed(media, 'wrong-type');
    const info = media.kind === 'picture' ? readPicture(head) : null;
    // Where a photo was taken is nobody's business.
    const clean = info && stripPictureData(head, info.type);
    if (
      media.kind === 'picture' &&
      (!clean ||
        Math.min(info!.width, info!.height) < 1 ||
        Math.max(info!.width, info!.height) > MAX_PICTURE_SIDE)
    )
      return failed(media, 'broken');
    // Of two that say it's here, one goes on.
    const moved = await jobs.update(
      media.id,
      {
        state: 'ready',
        mime,
        ...(info && clean
          ? { width: info.width, height: info.height, bytes: clean.length }
          : {}),
      },
      ['waiting']
    );
    if (moved && clean) await bucket.put(key, clean);
    if (moved && checker) {
      if ('scan' in checker) await checkFile(parts, media.id, checker.scan);
      else
        await checker.queue.send({ id: media.id }).catch((error: unknown) =>
          // The checker looks for files it was never told of.
          console.error(
            JSON.stringify({
              message: 'A course file could not be put in line to be checked',
              error: error instanceof Error ? error.message : 'unknown',
            })
          )
        );
    }
    return answer(media.id);
  }

  /** The browser says it's sent, or somebody asks again. */
  async function finish(id: unknown): Promise<MediaAnswer> {
    const media = await mine(id);
    if (!media) return refuse('gone');
    if (media.store === 'r2') return arrived(media);
    if (!host) return refuse('not-set-up', 'video');
    const asked = await asking('its host could not be asked', () =>
      syncVideo({ db, bucket, host, clock }, media)
    );
    return asked ? answer(media.id) : refuse('try-again');
  }

  async function remove(id: unknown): Promise<Done> {
    const media = await mine(id);
    if (!media) return refuse('gone');
    const removed = await store.remove(media.id);
    if (!removed.ok)
      return removed.reason === 'in-use'
        ? refuse('in-use', undefined, { uses: await store.uses(media.id) })
        : refuse('gone');
    // Now if it can be, at night if not.
    try {
      await deleteRemoved(
        { db, bucket, clock, host },
        await jobs.toDelete(1, media.id)
      );
    } catch (error) {
      console.error(
        JSON.stringify({
          message: 'A removed course file is still to be deleted',
          error: error instanceof Error ? error.message : 'unknown',
        })
      );
    }
    return { ok: true };
  }

  /** One of a file's captions, with the file. */
  async function trackOf(id: unknown, trackId: unknown) {
    const media = await mine(id);
    if (!media) return null;
    const track = (await store.tracks(media.id)).find(
      (one) => one.id === trackId
    );
    return track ? { media, track } : null;
  }

  async function keepText(
    media: Media,
    track: { kind: TrackKind; language: string; source: Track['source'] },
    text: string,
    by?: string
  ): Promise<Done<{ track: TrackView }>> {
    const id = newId();
    const storeKey = courseTrackKey(media.id, id);
    const before = await store.tracks(media.id);
    const old = before.find(
      (one) => one.kind === track.kind && one.language === track.language
    );
    await bucket.put(storeKey, new TextEncoder().encode(text), {
      httpMetadata: {
        contentType:
          track.kind === 'captions'
            ? 'text/vtt; charset=utf-8'
            : 'text/plain; charset=utf-8',
      },
    });
    const saved = await store.saveTrack(media.id, {
      id,
      ...track,
      storeKey,
      isDefault:
        old?.isDefault ?? !before.some((one) => one.kind === track.kind),
    });
    if (!saved.ok) {
      await bucket.delete(storeKey);
      return refuse('gone');
    }
    if (saved.oldKey) await bucket.delete(saved.oldKey);
    // Whoever wrote or changed it has read it.
    if (by) await store.checkTrack(media.id, id, by);
    const now = (await store.tracks(media.id)).find((one) => one.id === id);
    return now ? { ok: true, track: trackView(now) } : refuse('try-again');
  }

  return {
    start,
    receive,
    finish,
    remove,

    /** Some by id, or a page of all of them, the newest first. */
    async list(
      ask: { ids: readonly string[] } | { kind?: MediaKind; before?: string }
    ): Promise<MediaView[]> {
      return views(
        'ids' in ask
          ? await store.some(ask.ids.filter(isId).slice(0, 100))
          : await store.list(ask)
      );
    },

    async rename(id: unknown, fileName: unknown): Promise<MediaAnswer> {
      const media = await mine(id);
      if (!media) return refuse('gone');
      if (typeof fileName !== 'string') return refuse('bad-value');
      const done = await store.rename(media.id, fileName);
      return done.ok ? answer(media.id) : refuse('bad-value');
    },

    /** Which moment of a video is the picture shown before it plays. */
    async setPoster(id: unknown, seconds: unknown): Promise<MediaAnswer> {
      const media = await mine(id);
      if (!media) return refuse('gone');
      if (
        media.kind !== 'video' ||
        typeof seconds !== 'number' ||
        !(seconds >= 0 && seconds <= (media.seconds ?? 0))
      )
        return refuse('bad-value');
      await jobs.update(media.id, { posterSeconds: Math.floor(seconds) });
      return answer(media.id);
    },

    /** The team's own look at a video. Learners go through the player. */
    async watch(id: unknown): Promise<Done<WatchLinks>> {
      const media = await mine(id);
      if (!media) return refuse('gone');
      if (media.kind !== 'video') return refuse('bad-value');
      if (!host || host.name !== media.store)
        return refuse('not-set-up', 'video');
      if (media.state !== 'ready' || !media.playbackKey)
        return refuse('not-ready');
      return { ok: true, ...(await host.watch(media.playbackKey, media)) };
    },

    /** A file of theirs with its row, for the route that opens it. */
    file: mine,

    async readCaptions(
      id: unknown,
      trackId: unknown
    ): Promise<Done<{ track: TrackView; cues: Cue[]; vtt: string }>> {
      const found = await trackOf(id, trackId);
      if (!found) return refuse('gone');
      const file = await bucket.get(found.track.storeKey);
      if (!file?.body) return refuse('gone');
      const vtt = new TextDecoder().decode(await read(file.body));
      return {
        ok: true,
        track: trackView(found.track),
        cues: found.track.kind === 'captions' ? (readCues(vtt) ?? []) : [],
        vtt,
      };
    },

    async saveCaptions(
      id: unknown,
      input: { language?: unknown; text?: unknown; trackId?: unknown }
    ): Promise<Done<{ track: TrackView }>> {
      const media = await mine(id);
      if (!media) return refuse('gone');
      if (media.kind !== 'video' && media.kind !== 'audio')
        return refuse('bad-value');
      const edited = input.trackId
        ? await trackOf(id, input.trackId)
        : undefined;
      if (edited === null) return refuse('gone');
      if (edited && edited.track.kind !== 'captions')
        return refuse('bad-value');
      const language = edited?.track.language ?? captionTag(input.language);
      if (!language || typeof input.text !== 'string')
        return refuse('bad-value');
      if (bytesOf(input.text) > MAX_TEXT_BYTES)
        return refuse('captions-too-big');
      const cues = readCues(input.text);
      if (!cues) return refuse('bad-captions');
      return keepText(
        media,
        {
          kind: 'captions',
          language,
          source: edited ? 'edited' : 'uploaded',
        },
        cuesToVtt(cues),
        parts.by
      );
    },

    async checkCaptions(
      id: unknown,
      trackId: unknown
    ): Promise<Done<{ track: TrackView }>> {
      const found = await trackOf(id, trackId);
      if (!found) return refuse('gone');
      const done = await store.checkTrack(
        found.media.id,
        found.track.id,
        parts.by
      );
      return done.ok
        ? { ok: true, track: { ...trackView(found.track), checked: true } }
        : refuse('gone');
    },

    async removeCaptions(id: unknown, trackId: unknown): Promise<Done> {
      const found = await trackOf(id, trackId);
      if (!found) return refuse('gone');
      const gone = await store.removeTrack(found.media.id, found.track.id);
      if (!gone.ok) return refuse('gone');
      await bucket.delete(gone.key);
      return { ok: true };
    },

    /** Typed by the creator: plain text to read in place of listening. */
    async saveTranscript(
      id: unknown,
      input: { language?: unknown; text?: unknown }
    ): Promise<Done<{ track: TrackView }>> {
      const media = await mine(id);
      if (!media) return refuse('gone');
      if (media.kind !== 'video' && media.kind !== 'audio')
        return refuse('bad-value');
      const language = captionTag(input.language);
      if (!language || typeof input.text !== 'string')
        return refuse('bad-value');
      if (bytesOf(input.text) > MAX_TEXT_BYTES)
        return refuse('captions-too-big');
      const text = cleanTranscript(input.text);
      if (!text) return refuse('bad-value');
      return keepText(
        media,
        { kind: 'transcript', language, source: 'uploaded' },
        text,
        parts.by
      );
    },

    /** How much video the page uses. */
    async videoUse(): Promise<Done<VideoUse>> {
      const { all, known } = await spent();
      return known ? { ok: true, ...all } : refuse('try-again');
    },
  };
}
export type CourseMedia = ReturnType<typeof courseMedia>;
