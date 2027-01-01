/*
 * Presigned addresses for R2's S3 API (app#1144): an address that lets
 * whoever holds it PUT one object, of one size, for a few minutes, so a
 * font goes from the browser or an agent straight to the bucket, not
 * through the app. Signed with AWS Signature Version 4 using WebCrypto, so
 * it runs in the Worker and in tests with no SDK.
 *
 * The keys are an R2 API token's S3 access key, kept as Worker secrets
 * (docs/DEPLOY.md). Without them r2Signer() is null and uploads use the
 * app's own one-time address instead.
 */

const encoder = new TextEncoder();

const hex = (bytes: ArrayBuffer) =>
  [...new Uint8Array(bytes)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');

const sha256Hex = async (text: string) =>
  hex(await crypto.subtle.digest('SHA-256', encoder.encode(text)));

async function hmac(key: ArrayBuffer, text: string) {
  const imported = await crypto.subtle.importKey(
    'raw',
    key,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  return crypto.subtle.sign('HMAC', imported, encoder.encode(text));
}

/** Encodes as S3 wants: everything but A-Z a-z 0-9 - _ . ~ (and / in paths). */
const encode = (text: string, keepSlash = false) =>
  [...encoder.encode(text)]
    .map((byte) => {
      const char = String.fromCharCode(byte);
      return /[A-Za-z0-9\-_.~]/.test(char) || (keepSlash && char === '/')
        ? char
        : `%${byte.toString(16).toUpperCase().padStart(2, '0')}`;
    })
    .join('');

export interface PresignInput {
  method: 'GET' | 'PUT';
  host: string;
  /** The object's path, starting with "/". */
  path: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  /** How long the address works, in seconds (at most 7 days). */
  expires: number;
  /** When it's signed; now when left out. */
  at?: Date;
  /** Headers the sender must send exactly, as content-length. */
  headers?: Record<string, string>;
  /** What the answer's own headers say, as response-content-type. */
  answer?: Record<string, string>;
}

/** An address signed with Signature Version 4 in its query (service s3). */
export async function presignUrl(input: PresignInput): Promise<string> {
  const stamp = (input.at ?? new Date())
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '');
  const day = stamp.slice(0, 8);
  const scope = `${day}/${input.region}/s3/aws4_request`;
  const headers: Record<string, string> = { host: input.host };
  for (const [name, value] of Object.entries(input.headers ?? {}))
    headers[name.toLowerCase()] = value.trim();
  const names = Object.keys(headers).sort();
  const signedHeaders = names.join(';');
  const query: [string, string][] = [
    ['X-Amz-Algorithm', 'AWS4-HMAC-SHA256'],
    ['X-Amz-Credential', `${input.accessKeyId}/${scope}`],
    ['X-Amz-Date', stamp],
    ['X-Amz-Expires', String(input.expires)],
    ['X-Amz-SignedHeaders', signedHeaders],
    ...Object.entries(input.answer ?? {}),
  ];
  const canonicalQuery = query
    .map(([key, value]) => [encode(key), encode(value)])
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([key, value]) => `${key}=${value}`)
    .join('&');
  const path = encode(input.path, true);
  const canonical = [
    input.method,
    path,
    canonicalQuery,
    names.map((name) => `${name}:${headers[name]}\n`).join(''),
    signedHeaders,
    'UNSIGNED-PAYLOAD',
  ].join('\n');
  const toSign = [
    'AWS4-HMAC-SHA256',
    stamp,
    scope,
    await sha256Hex(canonical),
  ].join('\n');
  let key = await hmac(
    encoder.encode(`AWS4${input.secretAccessKey}`).buffer as ArrayBuffer,
    day
  );
  for (const part of [input.region, 's3', 'aws4_request'])
    key = await hmac(key, part);
  const signature = hex(await hmac(key, toSign));
  return `https://${input.host}${path}?${canonicalQuery}&X-Amz-Signature=${signature}`;
}

/** What it takes to sign for one R2 bucket. */
export interface R2Signer {
  accountId: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
}

/**
 * The signer for the bucket uploads go to, from the Worker's secrets
 * R2_ACCOUNT_ID, R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY and its
 * R2_FILES_BUCKET (the FILES binding's bucket name); null when any is
 * missing.
 */
export function r2Signer(
  env: Record<string, string | undefined> = process.env
): R2Signer | null {
  const accountId = env.R2_ACCOUNT_ID?.trim();
  const bucket = env.R2_FILES_BUCKET?.trim();
  const accessKeyId = env.R2_ACCESS_KEY_ID?.trim();
  const secretAccessKey = env.R2_SECRET_ACCESS_KEY?.trim();
  if (!accountId || !bucket || !accessKeyId || !secretAccessKey) return null;
  if (!/^[0-9a-f]{32}$/.test(accountId)) return null;
  return { accountId, bucket, accessKeyId, secretAccessKey };
}

/** An address that PUTs exactly `bytes` bytes to `key`, for `seconds`. */
export const presignR2Put = (
  signer: R2Signer,
  key: string,
  bytes: number,
  seconds: number
) =>
  presignUrl({
    method: 'PUT',
    host: `${signer.accountId}.r2.cloudflarestorage.com`,
    path: `/${signer.bucket}/${key}`,
    region: 'auto',
    accessKeyId: signer.accessKeyId,
    secretAccessKey: signer.secretAccessKey,
    expires: seconds,
    headers: { 'content-length': String(bytes) },
  });

/**
 * An address that reads one object for `seconds`, answered with the type and
 * the Content-Disposition given here, whatever was kept with it.
 */
export const presignR2Get = (
  signer: R2Signer,
  key: string,
  seconds: number,
  { type, disposition }: { type: string; disposition: string }
) =>
  presignUrl({
    method: 'GET',
    host: `${signer.accountId}.r2.cloudflarestorage.com`,
    path: `/${signer.bucket}/${key}`,
    region: 'auto',
    accessKeyId: signer.accessKeyId,
    secretAccessKey: signer.secretAccessKey,
    expires: seconds,
    answer: {
      'response-content-type': type,
      'response-content-disposition': disposition,
      'response-cache-control': 'private, no-store',
    },
  });
