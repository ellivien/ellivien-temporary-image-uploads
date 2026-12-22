const { isAuthorisedImageRequest, jsonResponse, unauthorizedResponse } = require('./image-upload-auth.cjs');
const { isSafePrivateImageKey, readR2Image } = require('./image-r2-storage.cjs');

const MAX_DOWNLOAD_BYTES = 4 * 1024 * 1024;

exports.handler = async (event) => {
  if (event.httpMethod !== 'GET') return jsonResponse(405, { error: 'Method not allowed' });
  if (!isAuthorisedImageRequest(event)) return unauthorizedResponse();

  const key = String(event.queryStringParameters?.key || '');
  if (!isSafePrivateImageKey(key)) return jsonResponse(400, { error: 'Invalid image key' });

  try {
    const image = await readR2Image(key, MAX_DOWNLOAD_BYTES);
    return {
      statusCode: 200,
      headers: {
        'Content-Type': image.contentType,
        'Content-Length': String(image.buffer.length),
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; sandbox"
      },
      isBase64Encoded: true,
      body: image.buffer.toString('base64')
    };
  } catch (error) {
    const missing = error?.name === 'NoSuchKey' || error?.$metadata?.httpStatusCode === 404;
    console.error('Private image read failed:', missing ? 404 : 500, error.message);
    return jsonResponse(missing ? 404 : 500, { error: missing ? 'Image not found' : 'Unable to read image' });
  }
};
