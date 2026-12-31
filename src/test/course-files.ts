/*
 * What the tests of files in lessons need beside courseWorld: a bucket in
 * memory that behaves as R2 does, the made-up video host on a real port, and
 * keys made for the run.
 */
import { createHash, createHmac, generateKeyPairSync } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { standInMux } from '../../e2e/stand-in-mux.mjs';
import type { CourseBucket } from '../lib/courses/file-check.ts';
import { videoHost } from '../lib/courses/video/settings.ts';

interface Kept {
  bytes: Uint8Array;
  type?: string;
}
/** An R2 bucket in memory. `kept` is what's in it, by key. */
export function madeUpBucket(): CourseBucket & { kept: Map<string, Kept> } {
  const kept = new Map<string, Kept>();
  const etagOf = (bytes: Uint8Array) =>
    createHash('md5').update(bytes).digest('hex');
  return {
    kept,
    async get(key, { range, onlyIf } = {}) {
      const found = kept.get(key);
      if (!found) return null;
      const { bytes } = found;
      const etag = etagOf(bytes);
      if (onlyIf && onlyIf.etagMatches !== etag)
        return { size: bytes.length, etag };
      const part = range
        ? bytes.slice(range.offset, range.offset + range.length)
        : bytes.slice();
      return { body: new Response(part).body!, size: bytes.length, etag };
    },
    async put(key, value, options) {
      kept.set(key, {
        bytes:
          value instanceof Uint8Array
            ? value.slice()
            : new Uint8Array(await new Response(value).arrayBuffer()),
        type: options?.httpMetadata?.contentType,
      });
    },
    async delete(keys) {
      for (const key of [keys].flat()) kept.delete(key);
    },
  };
}

/** Made for this run: nobody's. */
const pair = generateKeyPairSync('rsa', { modulusLength: 2048 });
export const publicKey = pair.publicKey;
export const pemOf = (type: 'pkcs1' | 'pkcs8') =>
  pair.privateKey.export({ type, format: 'pem' }) as string;

export const MESSAGE_SECRET = 'made-up-message-secret';
/** The header a message comes with. */
export const signedAt = (body: string, at: Date, secret = MESSAGE_SECRET) => {
  const time = Math.floor(at.getTime() / 1000);
  const signature = createHmac('sha256', secret)
    .update(`${time}.${body}`)
    .digest('hex');
  return new Headers({ 'mux-signature': `t=${time},v1=${signature}` });
};

export async function madeUpMux(clock?: () => Date) {
  const server = createServer((req, res) => {
    void mux
      .handle(req, res, new URL(req.url!, 'http://x').pathname)
      .then((mine) => mine || res.writeHead(404).end());
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const mux = standInMux({ base });
  const env = {
    MUX_TOKEN_ID: 'made-up-id',
    MUX_TOKEN_SECRET: 'made-up-secret',
    MUX_WEBHOOK_SECRET: MESSAGE_SECRET,
    MUX_SIGNING_KEY_ID: 'made-up-key',
    MUX_SIGNING_KEY: Buffer.from(pemOf('pkcs1')).toString('base64'),
    MUX_STAND_IN: base,
  };
  return {
    mux,
    base,
    env,
    host: videoHost(env, { clock })!,
    /** Sends a whole made-up film. */
    async send(url: string, bytes = 1000) {
      const answer = await fetch(url, {
        method: 'PUT',
        body: new Uint8Array(bytes),
      });
      if (!answer.ok) throw new Error(`The stand-in said ${answer.status}`);
    },
    stop: () => {
      server.closeAllConnections();
      server.close();
    },
  };
}
