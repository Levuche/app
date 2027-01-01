/*
 * Lessons' videos at Mux, asked with fetch. Every video is made with signed
 * playback only, at basic quality and 1080p at most. Its keys are the
 * Worker's secrets (docs/DEPLOY.md, "Videos in courses").
 */
import {
  HostDown,
  type HostMessage,
  type HostUpload,
  type HostVideo,
  type VideoHost,
  type WatchLinks,
} from './host.ts';

export interface MuxKeys {
  tokenId: string;
  tokenSecret: string;
  /** Signs who may watch: its id, and the private key as Mux gives it. */
  signingKeyId: string;
  signingKey: string;
  /** Without it messages are refused, and the nightly look does the work. */
  webhookSecret: string | null;
  /** The tests' stand-in, in place of Mux's three addresses. */
  standIn?: string | null;
  fetchFn?: typeof fetch;
  clock?: () => Date;
}

const TIMEOUT_MS = 8_000;
/** How long the browser may take to send a video. */
const UPLOAD_SECONDS = 24 * 60 * 60;
/** Parts must be a multiple of 256 KB. */
const PART_BYTES = 8 * 1024 * 1024;
/** How old a message's signature may be, as Mux's own code has it. */
export const MESSAGE_MINUTES = 5;
/** Captions are small; more than this isn't captions. */
const MAX_CAPTIONS = 5_000_000;

const encoder = new TextEncoder();
const base64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
const bytesOf64 = (text: string) =>
  Uint8Array.from(atob(text.replace(/\s+/g, '')), (one) => one.charCodeAt(0));

const lengthOf = (n: number) =>
  n < 0x80
    ? [n]
    : n < 0x100
      ? [0x81, n]
      : n < 0x10000
        ? [0x82, n >> 8, n & 0xff]
        : [0x83, n >> 16, (n >> 8) & 0xff, n & 0xff];

/** An older kind of key (PKCS#1) in the wrapping WebCrypto wants (PKCS#8). */
function wrapped(key: Uint8Array): Uint8Array {
  // Version 0, then "this is an RSA key".
  const front = [
    ...[0x02, 0x01, 0x00, 0x30, 0x0d, 0x06, 0x09, 0x2a, 0x86, 0x48],
    ...[0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01, 0x05, 0x00],
  ];
  const inner = [...front, 0x04, ...lengthOf(key.length), ...key];
  return Uint8Array.from([0x30, ...lengthOf(inner.length), ...inner]);
}

/** Mux gives the key as a PEM file in base64; a plain PEM works too. */
export async function importSigningKey(given: string): Promise<CryptoKey> {
  const pem = given.includes('-----BEGIN')
    ? given.replace(/\\n/g, '\n')
    : new TextDecoder().decode(bytesOf64(given));
  const found =
    /-----BEGIN (RSA )?PRIVATE KEY-----([\s\S]+?)-----END (?:RSA )?PRIVATE KEY-----/.exec(
      pem
    );
  if (!found) throw new Error('MUX_SIGNING_KEY is not a private key');
  const der = bytesOf64(found[2]);
  return crypto.subtle.importKey(
    'pkcs8',
    (found[1] ? wrapped(der) : der) as Uint8Array<ArrayBuffer>,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign']
  );
}

async function sign(
  key: CryptoKey,
  keyId: string,
  claims: Record<string, unknown>
): Promise<string> {
  const part = (value: object) =>
    base64url(encoder.encode(JSON.stringify(value)));
  const text = `${part({ alg: 'RS256', typ: 'JWT', kid: keyId })}.${part({
    ...claims,
    kid: keyId,
  })}`;
  const signature = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    key,
    encoder.encode(text)
  );
  return `${text}.${base64url(new Uint8Array(signature))}`;
}

/**
 * How long somebody may watch with one address: the film and half again,
 * for pauses, but an hour at least and five at most. The player asks for a
 * new one after that.
 */
export const watchSeconds = (seconds: number | null) =>
  Math.min(5 * 3600, Math.max(3600, Math.ceil((seconds ?? 0) * 1.5) + 900));

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
const text = (value: unknown) =>
  typeof value === 'string' && value ? value : null;
const list = (value: unknown) =>
  Array.isArray(value) ? value.map(record) : [];
const whole = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) && value > 0
    ? Math.round(value)
    : null;

/** Only ids as Mux makes them go into an address. */
const id = (value: string) => {
  if (!/^[A-Za-z0-9_-]{1,120}$/.test(value)) throw new HostDown('not an id');
  return value;
};

function toVideo(said: Record<string, unknown>): HostVideo {
  const tracks = list(said.tracks);
  const picture = tracks.find((one) => one.type === 'video');
  const signed = list(said.playback_ids).find((one) => one.policy === 'signed');
  return {
    id: String(said.id),
    state:
      said.status === 'ready'
        ? 'ready'
        : said.status === 'errored'
          ? 'failed'
          : 'preparing',
    seconds: whole(said.duration),
    width: whole(picture?.max_width),
    height: whole(picture?.max_height),
    playbackKey: text(signed?.id),
    captions: tracks.flatMap((one) =>
      one.type === 'text' &&
      one.text_source === 'generated_vod' &&
      one.status === 'ready' &&
      text(one.id) &&
      text(one.language_code)
        ? [{ id: String(one.id), language: String(one.language_code) }]
        : []
    ),
  };
}

export function muxHost(keys: MuxKeys): VideoHost {
  const send = keys.fetchFn ?? fetch;
  const clock = keys.clock ?? (() => new Date());
  const api = keys.standIn ?? 'https://api.mux.com';
  const streams = keys.standIn ?? 'https://stream.mux.com';
  const pictures = keys.standIn ?? 'https://image.mux.com';
  let signing: Promise<CryptoKey> | undefined;
  const signingKey = () => {
    signing ??= importSigningKey(keys.signingKey);
    // A wrong key is said every time, not kept as an answer.
    signing.catch(() => (signing = undefined));
    return signing;
  };

  /** What Mux answers, `data` taken out; null for "no such thing". */
  async function ask(
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    path: string,
    body?: object
  ): Promise<{ status: number; data: Record<string, unknown> }> {
    let response: Response;
    try {
      response = await send(`${api}/video/v1${path}`, {
        method,
        headers: {
          authorization: `Basic ${btoa(`${keys.tokenId}:${keys.tokenSecret}`)}`,
          ...(body ? { 'content-type': 'application/json' } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (response.status === 404) return { status: 404, data: {} };
      if (response.ok)
        return {
          status: response.status,
          data:
            response.status === 204
              ? {}
              : record(record(await response.json()).data),
        };
    } catch (error) {
      // Never the address or the keys.
      throw new HostDown('Mux did not answer', { cause: error });
    }
    await response.body?.cancel().catch(() => {});
    throw new HostDown(`Mux said ${response.status}`);
  }

  const token = async (
    playbackKey: string,
    audience: 'v' | 't',
    until: number,
    more: Record<string, unknown> = {}
  ) =>
    sign(await signingKey(), keys.signingKeyId, {
      sub: playbackKey,
      aud: audience,
      exp: until,
      ...more,
    });

  return {
    name: 'mux',

    // mux.com/docs/core/content-security-policy: a film's parts come from
    // many hosts of theirs.
    origins: keys.standIn
      ? {
          films: new URL(keys.standIn).origin,
          pictures: new URL(keys.standIn).origin,
        }
      : { films: 'https://*.mux.com', pictures: 'https://image.mux.com' },

    async startUpload({ mediaId, origin, captions }) {
      const { data } = await ask('POST', '/uploads', {
        cors_origin: origin,
        timeout: UPLOAD_SECONDS,
        new_asset_settings: {
          playback_policies: ['signed'],
          video_quality: 'basic',
          max_resolution_tier: '1080p',
          passthrough: mediaId,
          ...(captions
            ? {
                inputs: [
                  {
                    generated_subtitles: [
                      { language_code: captions, name: captions },
                    ],
                  },
                ],
              }
            : {}),
        },
      });
      const uploadId = text(data.id);
      const url = text(data.url);
      if (!uploadId || !url) throw new HostDown('Mux gave no upload address');
      return { uploadId, url, partBytes: PART_BYTES };
    },

    async readUpload(uploadId): Promise<HostUpload> {
      const { status, data } = await ask('GET', `/uploads/${id(uploadId)}`);
      const videoId = text(data.asset_id);
      if (videoId) return { state: 'made', videoId };
      const waiting = status !== 404 && data.status === 'waiting';
      // `asset_created` with no video yet: it's coming.
      const coming = data.status === 'asset_created';
      return { state: waiting || coming ? 'waiting' : 'gone', videoId: null };
    },

    async readVideo(videoId) {
      const { status, data } = await ask('GET', `/assets/${id(videoId)}`);
      return status === 404 ? null : toVideo(data);
    },

    async cancelUpload(uploadId) {
      const now = await this.readUpload(uploadId);
      if (now.state === 'waiting')
        await ask('PUT', `/uploads/${id(uploadId)}/cancel`);
    },

    async removeVideo(videoId) {
      await ask('DELETE', `/assets/${id(videoId)}`);
    },

    async captionText(playbackKey, captionId) {
      const until = Math.floor(clock().getTime() / 1000) + 300;
      const address = `${streams}/${id(playbackKey)}/text/${id(captionId)}.vtt?token=${await token(playbackKey, 'v', until)}`;
      try {
        const response = await send(address, {
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        const said = response.ok ? await response.text() : null;
        if (said !== null && said.length <= MAX_CAPTIONS) return said;
      } catch (error) {
        throw new HostDown('Mux did not answer', { cause: error });
      }
      throw new HostDown('Mux has no such captions');
    },

    async watch(playbackKey, { seconds, posterSeconds }): Promise<WatchLinks> {
      const until =
        Math.floor(clock().getTime() / 1000) + watchSeconds(seconds);
      const key = id(playbackKey);
      const [stream, poster] = await Promise.all([
        token(key, 'v', until),
        // A picture's size and moment have to be in what is signed.
        token(key, 't', until, {
          width: 1280,
          ...(posterSeconds === null ? {} : { time: posterSeconds }),
        }),
      ]);
      return {
        stream: `${streams}/${key}.m3u8?token=${stream}`,
        poster: `${pictures}/${key}/thumbnail.jpg?token=${poster}`,
        until: new Date(until * 1000).toISOString(),
      };
    },

    async readMessage(body, headers) {
      const secret = keys.webhookSecret;
      if (!secret) return 'not-set-up';
      if (
        !(await signedNow(body, headers.get('mux-signature'), secret, clock()))
      )
        return 'forged';
      let said: Record<string, unknown>;
      try {
        said = record(JSON.parse(body));
      } catch {
        return null;
      }
      const type = text(said.type) ?? '';
      const data = record(said.data);
      const message = (
        uploadId: unknown,
        videoId: unknown
      ): HostMessage | null =>
        text(uploadId) || text(videoId)
          ? { uploadId: text(uploadId), videoId: text(videoId) }
          : null;
      if (type.startsWith('video.upload.'))
        return message(data.id, data.asset_id);
      if (type === 'video.asset.track.ready')
        return message(null, data.asset_id);
      if (/^video\.asset\.(created|ready|errored)$/.test(type))
        return message(data.upload_id, data.id);
      return null;
    },
  };
}

/** Whether a message is Mux's own, and was sent in the last few minutes. */
async function signedNow(
  body: string,
  header: string | null,
  secret: string,
  now: Date
): Promise<boolean> {
  if (!header || header.length > 1000) return false;
  const parts = header.split(',').map((one) => one.trim().split('='));
  const time = parts.find(([name]) => name === 't')?.[1] ?? '';
  if (!/^\d{1,12}$/.test(time)) return false;
  if (Math.abs(now.getTime() / 1000 - Number(time)) > MESSAGE_MINUTES * 60)
    return false;
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['verify']
  );
  const said = encoder.encode(`${time}.${body}`);
  for (const [name, value] of parts) {
    if (name !== 'v1' || !/^[0-9a-f]{64}$/.test(value ?? '')) continue;
    const signature = Uint8Array.from(value.match(/../g)!, (two) =>
      parseInt(two, 16)
    );
    // Compared by WebCrypto, in the same time whatever is wrong.
    if (await crypto.subtle.verify('HMAC', key, signature, said)) return true;
  }
  return false;
}
