/*
 * Sends a lesson's file from the browser: asks the app where to, sends it
 * there, says it's sent. A video goes in parts, and a part that is lost goes
 * again from where the host has it. Client code.
 */
import {
  type MediaRefusal,
  type MediaRefused,
  type MediaView,
  refuse,
  type UploadWay,
} from './media-view.ts';
import type { MediaKind } from './words.ts';

export { stillOnItsWay } from './media-view.ts';

export type MediaResult = { ok: true; media: MediaView } | MediaRefused;
type Progress = (sent: number, all: number) => void;

/** Waits before each new try of a part, in milliseconds. */
const WAITS = [1000, 3000, 8000, 20_000, 45_000];
/** What tests put in place of the browser's own. */
export interface UploadTools {
  send?: typeof fetch;
  put?: (
    url: string,
    body: Blob,
    options: {
      headers?: Record<string, string>;
      signal?: AbortSignal;
      onProgress?: (sent: number) => void;
    }
  ) => Promise<{ status: number; range: string | null; body: string }>;
  wait?: (ms: number) => Promise<void>;
  seconds?: (file: File, kind: MediaKind) => Promise<number | undefined>;
}

const path = (workspaceId: string, id = '') =>
  `/api/sites/${encodeURIComponent(workspaceId)}/courses/media${id && `/${encodeURIComponent(id)}`}`;

/** Asks the app; a broken connection or an odd answer is `try-again`. */
async function ask<T extends { ok: true }>(
  send: typeof fetch,
  address: string,
  init?: RequestInit
): Promise<T | MediaRefused> {
  try {
    const response = await send(address, init);
    const said = (await response.json()) as T | MediaRefused | null;
    if (typeof said?.ok === 'boolean') return said;
  } catch {
    // Said below.
  }
  return refuse('try-again');
}

/** fetch tells nothing of how far a send is, so this is XMLHttpRequest. */
const browserPut: NonNullable<UploadTools['put']> = (
  url,
  body,
  { headers = {}, signal, onProgress }
) =>
  new Promise((done, fail) => {
    const request = new XMLHttpRequest();
    const stop = () => request.abort();
    request.open('PUT', url);
    for (const [name, value] of Object.entries(headers))
      request.setRequestHeader(name, value);
    request.upload.onprogress = (event) => onProgress?.(event.loaded);
    request.onload = () =>
      done({
        status: request.status,
        range: request.getResponseHeader('range'),
        body: request.responseText,
      });
    request.onerror = () => fail(new Error('lost'));
    request.onabort = () => fail(new Error('stopped'));
    request.onloadend = () => signal?.removeEventListener('abort', stop);
    if (signal?.aborted) return fail(new Error('stopped'));
    signal?.addEventListener('abort', stop);
    request.send(body);
  });

/** How long a film or a sound is, when the browser can tell. */
const browserSeconds: NonNullable<UploadTools['seconds']> = (file, kind) =>
  new Promise((done) => {
    if (kind !== 'video' && kind !== 'audio') return done(undefined);
    const element = document.createElement(kind);
    const url = URL.createObjectURL(file);
    const end = (seconds?: number) => {
      clearTimeout(timer);
      element.removeAttribute('src');
      URL.revokeObjectURL(url);
      done(seconds && Number.isFinite(seconds) ? seconds : undefined);
    };
    // Some films never say: the host counts them.
    const timer = setTimeout(end, 5000);
    element.preload = 'metadata';
    element.onloadedmetadata = () => end(element.duration);
    element.onerror = () => end();
    element.src = url;
  });

const fine = (status: number) => status >= 200 && status < 300;

/** True once all of it is there. */
async function sendParts(
  url: string,
  file: Blob,
  partBytes: number,
  tools: Required<Pick<UploadTools, 'put' | 'wait'>>,
  signal?: AbortSignal,
  onProgress?: Progress
): Promise<boolean> {
  let at = 0;
  let best = 0;
  let tries = 0;
  /** What the host has, in place of what we think it has. */
  let unsure = false;
  while (!signal?.aborted) {
    try {
      const to = Math.min(at + partBytes, file.size);
      const answer = unsure
        ? await tools.put(url, new Blob([]), {
            headers: { 'Content-Range': `bytes */${file.size}` },
            signal,
          })
        : await tools.put(url, file.slice(at, to), {
            headers: { 'Content-Range': `bytes ${at}-${to - 1}/${file.size}` },
            signal,
            onProgress: (sent) => onProgress?.(at + sent, file.size),
          });
      if (fine(answer.status)) {
        onProgress?.(file.size, file.size);
        return true;
      }
      if (answer.status === 308) {
        // Not every host lets a page read how much it has. Then a part it
        // took is there whole; one sent twice does no harm.
        const has = /-(\d+)$/.exec(answer.range ?? '');
        const next = has ? Number(has[1]) + 1 : unsure ? at : to;
        // Only going further than ever is a good try, or this never ends.
        const further = next > best;
        if (further) [best, tries] = [next, 0];
        at = next;
        onProgress?.(Math.min(at, file.size), file.size);
        if (at < file.size && (unsure || further)) {
          unsure = false;
          continue;
        }
      }
      // Its address ran out, or it isn't wanted any more.
      if (answer.status === 404 || answer.status === 410) return false;
    } catch {
      // Lost: ask what arrived, after a while.
    }
    if (signal?.aborted || tries >= WAITS.length) return false;
    await tools.wait(WAITS[tries++]);
    unsure = true;
  }
  return false;
}

async function sendWhole(
  url: string,
  file: Blob,
  tools: Required<Pick<UploadTools, 'put' | 'wait'>>,
  signal?: AbortSignal,
  onProgress?: Progress
): Promise<{ sent: boolean; said?: MediaRefused }> {
  for (let tries = 0; !signal?.aborted; tries++) {
    try {
      const answer = await tools.put(url, file, {
        signal,
        onProgress: (sent) => onProgress?.(sent, file.size),
      });
      if (fine(answer.status)) return { sent: true };
      // The app's own address says why, in words.
      const said = JSON.parse(answer.body || 'null') as MediaRefused | null;
      if (said?.ok === false) return { sent: false, said };
      if (answer.status < 500) return { sent: false };
    } catch {
      // Lost, or an answer that isn't the app's: once more.
    }
    if (tries >= 2) break;
    await tools.wait(WAITS[tries]);
  }
  return { sent: false };
}

/**
 * Uploads a file for a lesson and answers how it's doing then: `processing`,
 * `checking` or `ready`. The page must stay open until it answers.
 */
export async function uploadMedia(
  workspaceId: string,
  file: File,
  {
    kind,
    language,
    onProgress,
    signal,
  }: {
    kind: MediaKind;
    /** The course's, for captions that come by themselves. */
    language?: string;
    onProgress?: Progress;
    signal?: AbortSignal;
  },
  tools: UploadTools = {}
): Promise<MediaResult> {
  const send = tools.send ?? fetch;
  const parts = {
    put: tools.put ?? browserPut,
    wait:
      tools.wait ??
      ((ms: number) => new Promise<void>((done) => setTimeout(done, ms))),
  };
  const started = await ask<{ ok: true; media: MediaView; upload: UploadWay }>(
    send,
    path(workspaceId),
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        kind,
        fileName: file.name,
        bytes: file.size,
        language,
        seconds: await (tools.seconds ?? browserSeconds)(file, kind),
      }),
      signal,
    }
  );
  const stopped = () => refuse('stopped' satisfies MediaRefusal, kind);
  if (!started.ok) return signal?.aborted ? stopped() : started;
  const { media, upload } = started;
  const { sent, said } =
    upload.how === 'parts'
      ? {
          sent: await sendParts(
            upload.url,
            file,
            upload.partBytes ?? 8 * 1024 * 1024,
            parts,
            signal,
            onProgress
          ),
          said: undefined,
        }
      : await sendWhole(upload.url, file, parts, signal, onProgress);
  if (!sent) return said ?? stopped();
  return finish(send, workspaceId, media.id, parts.wait);
}

/** Says it's sent: a file that is there and nobody was told of helps no one. */
async function finish(
  send: typeof fetch,
  workspaceId: string,
  id: string,
  wait: (ms: number) => Promise<void>
): Promise<MediaResult> {
  for (let tries = 0; ; tries++) {
    const answer = await askAgain(workspaceId, id, send);
    if (answer.ok || answer.reason !== 'try-again' || tries >= 3) return answer;
    await wait(WAITS[tries]);
  }
}

/**
 * Has a video's host asked how it's doing now, for one that takes long. Not
 * more than once a minute: mediaStatus is enough in between.
 */
export const askAgain = (
  workspaceId: string,
  id: string,
  send: typeof fetch = fetch
): Promise<MediaResult> => ask(send, path(workspaceId, id), { method: 'POST' });

/** How some files are doing, up to 100; those not theirs are left out. */
export async function mediaStatus(
  workspaceId: string,
  ids: readonly string[],
  send: typeof fetch = fetch
): Promise<MediaView[]> {
  if (!ids.length) return [];
  const query = new URLSearchParams({ ids: ids.slice(0, 100).join(',') });
  return listed(send, `${path(workspaceId)}?${query}`);
}

/** The page's files, the newest first; `before` a createdAt for more. */
export async function listMedia(
  workspaceId: string,
  { kind, before }: { kind?: MediaKind; before?: string } = {},
  send: typeof fetch = fetch
): Promise<MediaView[]> {
  const query = new URLSearchParams({
    ...(kind ? { kind } : {}),
    ...(before ? { before } : {}),
  });
  return listed(send, `${path(workspaceId)}?${query}`);
}

async function listed(send: typeof fetch, address: string) {
  const answer = await ask<{ ok: true; media: MediaView[] }>(send, address);
  return answer.ok ? answer.media : [];
}
