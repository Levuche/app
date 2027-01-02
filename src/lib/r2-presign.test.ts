// Presigned R2 addresses for font uploads (app#1144). Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  presignR2Get,
  presignR2Put,
  presignUrl,
  r2Signer,
} from './r2-presign.ts';

test('signs as AWS’s own presigned example does', async () => {
  // The example in AWS’s "Authenticating Requests: Using Query Parameters".
  const url = await presignUrl({
    method: 'GET',
    host: 'examplebucket.s3.amazonaws.com',
    path: '/test.txt',
    region: 'us-east-1',
    accessKeyId: 'AKIAIOSFODNN7EXAMPLE',
    secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
    expires: 86400,
    at: new Date('2013-05-24T00:00:00Z'),
  });
  assert.equal(
    new URL(url).searchParams.get('X-Amz-Signature'),
    'aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404'
  );
});

test('an R2 upload address is for one key, one size and a few minutes', async () => {
  const signer = r2Signer({
    R2_ACCOUNT_ID: 'a'.repeat(32),
    R2_FILES_BUCKET: 'levuche-files-dev',
    R2_ACCESS_KEY_ID: 'key',
    R2_SECRET_ACCESS_KEY: 'secret',
  });
  assert.ok(signer);
  const url = new URL(await presignR2Put(signer, 'font-uploads/x', 1234, 600));
  assert.equal(url.host, `${'a'.repeat(32)}.r2.cloudflarestorage.com`);
  assert.equal(url.pathname, '/levuche-files-dev/font-uploads/x');
  assert.equal(url.searchParams.get('X-Amz-Expires'), '600');
  assert.equal(
    url.searchParams.get('X-Amz-SignedHeaders'),
    'content-length;host'
  );
  assert.match(url.searchParams.get('X-Amz-Credential') ?? '', /\/auto\/s3\//);
});

test('a link to read says itself how the file is answered', async () => {
  const signer = {
    accountId: 'a'.repeat(32),
    bucket: 'made-up',
    accessKeyId: 'key',
    secretAccessKey: 'secret',
  };
  const link = async (type: string) =>
    new URL(
      await presignR2Get(signer, 'course-files/x', 900, {
        type,
        disposition: `attachment; filename="a b.pdf"; filename*=UTF-8''a%20b.pdf`,
      })
    );
  const url = await link('application/pdf');
  const said = (name: string) => url.searchParams.get(name);
  assert.equal(url.pathname, '/made-up/course-files/x');
  assert.equal(said('X-Amz-Expires'), '900');
  assert.equal(said('X-Amz-SignedHeaders'), 'host');
  assert.equal(said('response-content-type'), 'application/pdf');
  assert.equal(
    said('response-content-disposition'),
    `attachment; filename="a b.pdf"; filename*=UTF-8''a%20b.pdf`
  );
  // It's in what is signed, so nobody can change it.
  assert.notEqual(
    said('X-Amz-Signature'),
    (await link('text/html')).searchParams.get('X-Amz-Signature')
  );
});

test('without every key there is no signer, and the app’s own address is used', () => {
  assert.equal(r2Signer({}), null);
  assert.equal(
    r2Signer({
      R2_ACCOUNT_ID: 'not-an-account',
      R2_FILES_BUCKET: 'b',
      R2_ACCESS_KEY_ID: 'k',
      R2_SECRET_ACCESS_KEY: 's',
    }),
    null
  );
});
