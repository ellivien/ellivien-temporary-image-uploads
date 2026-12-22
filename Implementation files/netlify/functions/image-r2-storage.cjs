const crypto = require('crypto');
const { S3Client, GetObjectCommand } = require('@aws-sdk/client-s3');

const PRIVATE_IMAGE_PREFIX = 'images/';
let cachedClient = null;

function requireR2Config() {
  const required = ['R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET_NAME'];
  const missing = required.filter(name => !process.env[name]);
  if (missing.length) throw new Error(`Missing R2 configuration: ${missing.join(', ')}`);
}

function getR2Client() {
  requireR2Config();
  if (!cachedClient) {
    cachedClient = new S3Client({
      region: 'auto',
      endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: process.env.R2_ACCESS_KEY_ID,
        secretAccessKey: process.env.R2_SECRET_ACCESS_KEY
      }
    });
  }
  return cachedClient;
}

function makePrivateImageKey(extension, now = new Date()) {
  const year = now.getUTCFullYear();
  const month = String(now.getUTCMonth() + 1).padStart(2, '0');
  const safeExtension = ['jpg', 'png', 'webp', 'gif'].includes(extension) ? extension : 'jpg';
  return `${PRIVATE_IMAGE_PREFIX}${year}/${month}/${crypto.randomUUID()}.${safeExtension}`;
}

function isSafePrivateImageKey(key) {
  const value = String(key || '');
  return value.length > PRIVATE_IMAGE_PREFIX.length &&
    value.length <= 512 &&
    value.startsWith(PRIVATE_IMAGE_PREFIX) &&
    !value.includes('..') &&
    !value.includes('\\') &&
    /^images\/[0-9]{4}\/[0-9]{2}\/[a-f0-9-]+\.(jpg|png|webp|gif)$/.test(value);
}

async function bodyToBuffer(body, maxBytes) {
  if (!body) return Buffer.alloc(0);
  if (typeof body.transformToByteArray === 'function') {
    const bytes = await body.transformToByteArray();
    if (bytes.byteLength > maxBytes) throw new Error('R2 image exceeds the allowed size');
    return Buffer.from(bytes);
  }
  const chunks = [];
  let total = 0;
  for await (const chunk of body) {
    const buffer = Buffer.from(chunk);
    total += buffer.length;
    if (total > maxBytes) throw new Error('R2 image exceeds the allowed size');
    chunks.push(buffer);
  }
  return Buffer.concat(chunks);
}

async function readR2Image(key, maxBytes) {
  const response = await getR2Client().send(new GetObjectCommand({ Bucket: process.env.R2_BUCKET_NAME, Key: key }));
  if (Number(response.ContentLength || 0) > maxBytes) throw new Error('R2 image exceeds the allowed size');
  return {
    buffer: await bodyToBuffer(response.Body, maxBytes),
    contentType: response.ContentType || 'application/octet-stream'
  };
}

module.exports = { getR2Client, isSafePrivateImageKey, makePrivateImageKey, readR2Image, requireR2Config };
