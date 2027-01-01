/*
 * Where lessons' videos live (docs/COURSES.md, "Files"). Everything else
 * talks to this, never to one company, so another can take its place: write
 * a second one beside mux.ts and choose it in settings.ts. A video keeps the
 * name of the host it's at (course_media.store).
 */

/** It didn't answer, or not in a way we know. Try again later. */
export class HostDown extends Error {
  constructor(why: string, options?: ErrorOptions) {
    super(why, options);
    this.name = 'HostDown';
  }
}

export interface HostUpload {
  /** `gone`: it ran out, was stopped, or the host doesn't know it. */
  state: 'waiting' | 'gone' | 'made';
  /** Once it's made into a video. */
  videoId: string | null;
}

export interface HostCaptions {
  id: string;
  /** The host's word for the language. */
  language: string;
}

export interface HostVideo {
  id: string;
  state: 'preparing' | 'ready' | 'failed';
  seconds: number | null;
  width: number | null;
  height: number | null;
  /** What it's played by. Opens nothing without a signed token. */
  playbackKey: string | null;
  /** Those it wrote itself and has ready. */
  captions: HostCaptions[];
}

/** What a message is about. What it says of it is read again from the host. */
export interface HostMessage {
  uploadId: string | null;
  videoId: string | null;
}

export interface WatchLinks {
  /** The stream (HLS), and the picture shown before it plays. */
  stream: string;
  poster: string;
  /** When both stop working. */
  until: string;
}

export interface VideoHost {
  /** In course_media.store. */
  readonly name: string;
  /** Where its films and its pictures load from, for the player's rules. */
  readonly origins: { films: string; pictures: string };
  /** Where the browser sends a video, in parts that can go on. */
  startUpload(input: {
    mediaId: string;
    /** The app's own address, which alone may send there. */
    origin: string;
    /** Write captions in this language; null for none. */
    captions: string | null;
  }): Promise<{ uploadId: string; url: string; partBytes: number }>;
  readUpload(uploadId: string): Promise<HostUpload>;
  /** Null: the host has no such video. */
  readVideo(videoId: string): Promise<HostVideo | null>;
  /** Both are fine when it's gone already. */
  cancelUpload(uploadId: string): Promise<void>;
  removeVideo(videoId: string): Promise<void>;
  /** Captions as the host wrote them, a VTT file. */
  captionText(playbackKey: string, captionId: string): Promise<string>;
  /** Signed for one video and a short while. Ask who may watch it first. */
  watch(
    playbackKey: string,
    of: { seconds: number | null; posterSeconds: number | null }
  ): Promise<WatchLinks>;
  /**
   * Reads a message: null when it's one we don't use. `forged` when its
   * signature is wrong, or it's too old to be the first time it's sent.
   */
  readMessage(
    body: string,
    headers: Headers
  ): Promise<HostMessage | null | 'forged' | 'not-set-up'>;
}
