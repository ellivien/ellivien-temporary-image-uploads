const assert = require('node:assert/strict');
const Module = require('node:module');
const path = require('node:path');
const test = require('node:test');

const functionsDir = path.resolve(__dirname, '../Implementation files/netlify/functions');
const originalLoad = Module._load;
let sendImpl = async () => ({});

class S3Client {
  send(command) {
    return sendImpl(command);
  }
}
class PutObjectCommand {
  constructor(input) { this.input = input; }
}
class GetObjectCommand {
  constructor(input) { this.input = input; }
}

Module._load = function patchedLoad(request, parent, isMain) {
  if (request === '@aws-sdk/client-s3') {
    return { S3Client, PutObjectCommand, GetObjectCommand };
  }
  return originalLoad.call(this, request, parent, isMain);
};

process.env.R2_ACCOUNT_ID = 'test-account';
process.env.R2_ACCESS_KEY_ID = 'test-key';
process.env.R2_SECRET_ACCESS_KEY = 'test-secret';
process.env.R2_BUCKET_NAME = 'test-bucket';

const auth = require(path.join(functionsDir, 'image-upload-auth.cjs'));
const storage = require(path.join(functionsDir, 'image-r2-storage.cjs'));
const upload = require(path.join(functionsDir, 'upload-image.js'));
const getImage = require(path.join(functionsDir, 'get-image.js'));

function localEvent(overrides = {}) {
  return {
    httpMethod: 'POST',
    headers: { host: 'localhost:8888', authorization: 'Bearer local-dev-bypass' },
    ...overrides
  };
}

test.after(() => {
  Module._load = originalLoad;
});

test('authentication fails closed outside bounded local development', () => {
  assert.equal(auth.isAuthorisedImageRequest({ headers: { host: 'example.net' } }), false);
  assert.equal(auth.isAuthorisedImageRequest({ headers: {
    host: 'example.net',
    authorization: 'Bearer local-dev-bypass'
  } }), false);
  assert.equal(auth.isAuthorisedImageRequest(localEvent()), true);
});

test('private keys are random-looking and path validated', () => {
  const key = storage.makePrivateImageKey('jpg', new Date('2026-11-25T12:00:00Z'));
  assert.match(key, /^images\/2026\/11\/[a-f0-9-]+\.jpg$/);
  assert.equal(storage.isSafePrivateImageKey(key), true);
  assert.equal(storage.isSafePrivateImageKey('images/../../secret'), false);
  assert.equal(storage.isSafePrivateImageKey('public/photo.jpg'), false);
});

test('image signatures are detected instead of trusting a claimed MIME type', () => {
  assert.deepEqual(upload._test.detectImageType(Buffer.from([0xff, 0xd8, 0xff, 0x00])), {
    mime: 'image/jpeg', extension: 'jpg'
  });
  assert.deepEqual(upload._test.detectImageType(Buffer.from('GIF89a rest')), {
    mime: 'image/gif', extension: 'gif'
  });
  assert.deepEqual(upload._test.detectImageType(Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a
  ])), {
    mime: 'image/png', extension: 'png'
  });
  assert.deepEqual(upload._test.detectImageType(Buffer.from('RIFFxxxxWEBP')), {
    mime: 'image/webp', extension: 'webp'
  });
  assert.equal(upload._test.detectImageType(Buffer.from('not an image')), null);
  assert.equal(upload._test.safeDisplayFileName('<bad>\nname.jpg'), 'bad name.jpg');
});

test('unauthenticated upload is rejected before storage', async () => {
  const response = await upload.handler({
    httpMethod: 'POST',
    headers: { host: 'example.net' },
    body: '{}'
  });
  assert.equal(response.statusCode, 401);
  assert.equal(response.headers['Cache-Control'], 'no-store');
});

test('empty, fake and oversized images are rejected', async () => {
  const empty = await upload.handler(localEvent({
    body: JSON.stringify({ fileName: 'empty.jpg', fileData: '' })
  }));
  assert.equal(empty.statusCode, 400);

  const fake = await upload.handler(localEvent({
    body: JSON.stringify({
      fileName: 'fake.jpg',
      fileData: Buffer.from('plain text').toString('base64')
    })
  }));
  assert.equal(fake.statusCode, 400);

  const oversized = Buffer.alloc(upload._test.MAX_UPLOAD_BYTES + 1, 0xff);
  const tooLarge = await upload.handler(localEvent({
    body: JSON.stringify({
      fileName: 'large.jpg',
      fileData: oversized.toString('base64')
    })
  }));
  assert.equal(tooLarge.statusCode, 413);
});

test('valid image is written privately and returns protected metadata', async () => {
  let commandInput = null;
  sendImpl = async command => {
    commandInput = command.input;
    return {};
  };
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xdb, 0x00]);
  const response = await upload.handler(localEvent({
    body: JSON.stringify({
      fileName: '<script>.jpg',
      fileType: 'text/html',
      fileData: jpeg.toString('base64')
    })
  }));
  const body = JSON.parse(response.body);
  assert.equal(response.statusCode, 200);
  assert.equal(commandInput.ContentType, 'image/jpeg');
  assert.equal(commandInput.CacheControl, 'private, no-store');
  assert.match(commandInput.Key, /^images\//);
  assert.match(body.fileUrl, /^\/\.netlify\/functions\/get-image\?key=/);
  assert.equal(body.fileType, 'image/jpeg');
});

test('protected retrieval rejects unsafe keys and serves safe images privately', async () => {
  const loggedOut = await getImage.handler({
    httpMethod: 'GET',
    headers: { host: 'example.net' },
    queryStringParameters: { key: 'images/2026/11/00000000-0000-0000-0000-000000000000.jpg' }
  });
  assert.equal(loggedOut.statusCode, 401);

  const unsafe = await getImage.handler({
    httpMethod: 'GET',
    headers: localEvent().headers,
    queryStringParameters: { key: 'images/../../secret' }
  });
  assert.equal(unsafe.statusCode, 400);

  sendImpl = async () => ({
    ContentLength: 4,
    ContentType: 'image/jpeg',
    Body: { transformToByteArray: async () => Uint8Array.from([0xff, 0xd8, 0xff, 0x00]) }
  });
  const safeKey = storage.makePrivateImageKey('jpg', new Date('2026-11-25T12:00:00Z'));
  const response = await getImage.handler({
    httpMethod: 'GET',
    headers: localEvent().headers,
    queryStringParameters: { key: safeKey }
  });
  assert.equal(response.statusCode, 200);
  assert.equal(response.headers['Cache-Control'], 'private, no-store');
  assert.equal(response.headers['X-Content-Type-Options'], 'nosniff');
  assert.equal(response.isBase64Encoded, true);
});
