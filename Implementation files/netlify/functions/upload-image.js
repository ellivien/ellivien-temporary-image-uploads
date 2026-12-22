const { PutObjectCommand } = require('@aws-sdk/client-s3');
const { isAuthorisedImageRequest, jsonResponse, unauthorizedResponse } = require('./image-upload-auth.cjs');
const { getR2Client, makePrivateImageKey } = require('./image-r2-storage.cjs');

// Netlify buffers 6 MB requests. Base64 adds roughly 33%, so keep decoded
// uploads below 4 MB and resize in the browser before posting them here.
const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;

function detectImageType(buffer) {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mime: 'image/jpeg', extension: 'jpg' };
  }
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { mime: 'image/png', extension: 'png' };
  }
  if (buffer.length >= 12 && buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP') {
    return { mime: 'image/webp', extension: 'webp' };
  }
  if (buffer.length >= 6 && ['GIF87a', 'GIF89a'].includes(buffer.subarray(0, 6).toString('ascii'))) {
    return { mime: 'image/gif', extension: 'gif' };
  }
  return null;
}

function safeDisplayFileName(value) {
  return String(value || 'image')
    .replace(/[\u0000-\u001f\u007f<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 160) || 'image';
}

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return jsonResponse(405, { error: 'Method not allowed' });
  if (!isAuthorisedImageRequest(event)) return unauthorizedResponse();

  try {
    const { fileName, fileData } = JSON.parse(event.body || '{}');
    if (!fileName || !fileData || typeof fileData !== 'string') {
      return jsonResponse(400, { error: 'Missing fileName or fileData' });
    }

    const buffer = Buffer.from(fileData, 'base64');
    if (!buffer.length) return jsonResponse(400, { error: 'Uploaded image was empty' });
    if (buffer.length > MAX_UPLOAD_BYTES) {
      return jsonResponse(413, { error: 'Image is too large after resizing', maxBytes: MAX_UPLOAD_BYTES });
    }

    const detected = detectImageType(buffer);
    if (!detected) {
      return jsonResponse(400, { error: 'File content is not a supported JPG, PNG, WEBP, or GIF image' });
    }

    const objectKey = makePrivateImageKey(detected.extension);
    await getR2Client().send(new PutObjectCommand({
      Bucket: process.env.R2_BUCKET_NAME,
      Key: objectKey,
      Body: buffer,
      ContentType: detected.mime,
      CacheControl: 'private, no-store'
    }));

    return jsonResponse(200, {
      success: true,
      fileKey: objectKey,
      fileUrl: `/.netlify/functions/get-image?key=${encodeURIComponent(objectKey)}`,
      originalName: safeDisplayFileName(fileName),
      fileType: detected.mime
    });
  } catch (error) {
    console.error('Private image upload failed:', error);
    return jsonResponse(500, { error: 'Image upload failed' });
  }
};

exports._test = { detectImageType, safeDisplayFileName, MAX_UPLOAD_BYTES };
