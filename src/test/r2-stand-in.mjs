// R2's S3 API for the tests of scripts/r2-items.mjs, kept in a folder: a
// process of its own, so a test that waits for a script (spawnSync) doesn't
// stop it. It takes one key pair, refuses a write over what's there when
// asked to (If-None-Match), and keeps each object's headers beside it.
//
//   node src/test/r2-stand-in.mjs <folder>     prints its address
import { createServer } from 'node:http';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';

const root = process.argv[2];
const KEPT = /^(x-amz-meta-|content-type$|cache-control$)/;

createServer((request, response) => {
  const chunks = [];
  request.on('data', (chunk) => chunks.push(chunk));
  request.on('end', () => {
    const say = (status, code) => {
      response.writeHead(status, { connection: 'close' });
      response.end(
        code && request.method !== 'HEAD'
          ? `<Error><Code>${code}</Code></Error>`
          : ''
      );
    };
    const path = decodeURIComponent(new URL(request.url, 'http://x').pathname);
    const [world, bucket, ...key] = path.slice(1).split('/');
    // Each test has a folder of its own in the address.
    const buckets = join(root, world);
    const file = join(buckets, bucket, ...key);
    if (
      !/^AWS4-HMAC-SHA256 Credential=test-key\//.test(
        request.headers.authorization ?? ''
      )
    )
      return say(403, 'AccessDenied');
    if (!existsSync(join(buckets, bucket))) return say(404, 'NoSuchBucket');
    const there = existsSync(file) && statSync(file).isFile();
    if (request.method === 'PUT') {
      if (!request.headers['content-length'])
        return say(411, 'MissingContentLength');
      if (there && request.headers['if-none-match'] === '*')
        return say(412, 'PreconditionFailed');
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, Buffer.concat(chunks));
      const about = join(buckets, '.headers', bucket, ...key);
      mkdirSync(dirname(about), { recursive: true });
      writeFileSync(
        about,
        JSON.stringify(
          Object.fromEntries(
            Object.entries(request.headers).filter(([name]) => KEPT.test(name))
          )
        )
      );
      return say(200);
    }
    if (!there) return say(404, 'NoSuchKey');
    const headers = JSON.parse(
      readFileSync(join(buckets, '.headers', bucket, ...key), 'utf8')
    );
    response.writeHead(200, { ...headers, connection: 'close' });
    response.end(request.method === 'HEAD' ? '' : readFileSync(file));
  });
}).listen(0, '127.0.0.1', function () {
  console.log(`http://127.0.0.1:${this.address().port}`);
});
