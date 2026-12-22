IMPORTANT COPY/PASTE WARNING
============================

Copy only code inside Markdown code blocks. Do not paste the three-backtick
guide markers into HTML or JavaScript.

# Private temporary image upload integration

This is the hardened pattern used by the current Ellivien portal:

1. The browser validates and resizes each selected image.
2. An authenticated Netlify Function stores it in a private R2 bucket.
3. The browser keeps only the returned protected URL and lightweight metadata.
4. When Send is pressed, the browser fetches the protected image once, converts
   it to a data URL, and attaches it only to the current model request.
5. Thread history stores the user's text and an attachment note, never image
   bytes or a data URL.
6. A Cloudflare lifecycle rule deletes the R2 object after ten days.

This is a merge pattern, not a replacement chat client. Preserve the portal's
existing thread, sync, memory, voice, title and error-recovery behaviour.

## Security requirement: connect portal authentication first

The supplied functions fail closed. They use an existing
`portal-auth-common.cjs` automatically when that file exposes
`isAuthorisedPortalRequest(event)`. If the portal uses different
authentication, edit `image-upload-auth.cjs` to call its real server-side
session check.

Do not:

- make the R2 bucket public;
- place an R2 credential or shared secret in browser JavaScript;
- remove authentication because the portal URL is difficult to guess;
- deploy the functions while production requests still receive the intentional
  `401 Image upload authentication is not configured` response.

The included localhost bypass works only on localhost/127.0.0.1 with
`Authorization: Bearer local-dev-bypass`.

## HTML

```html
<button id="attachmentButton" type="button" aria-label="Add image">+</button>
<input id="imageUploadInput"
       type="file"
       accept="image/jpeg,image/png,image/webp,image/gif"
       multiple
       hidden>
<div id="pendingImagePreview" class="pending-image-preview" hidden></div>
```

## State and limits

```js
const MAX_IMAGES_PER_MESSAGE = 4;
const MAX_SOURCE_IMAGE_BYTES = 20 * 1024 * 1024;
const IMAGE_MAX_DIMENSION = 1024;
const IMAGE_JPEG_QUALITY = 0.85;

let pendingImageAttachments = [];
let pendingImageUploadCount = 0;
```

The 20 MB source limit protects the browser. Images are resized to 1024 px
before upload. The server independently rejects decoded uploads over 4 MB,
leaving room below Netlify's 6 MB buffered-request limit after base64 overhead.

Each completed item contains metadata only:

```js
{
  id: 'img_...',
  originalName: 'photo.jpg',
  fileType: 'image/jpeg',
  fileKey: 'images/2026/11/uuid.jpg',
  fileUrl: '/.netlify/functions/get-image?key=...',
  previewUrl: 'blob:...' // browser-memory preview only; never persist
}
```

## Minimal UI wiring

```css
.pending-image-preview {
  display: flex;
  gap: 8px;
  max-width: 100%;
  overflow-x: auto;
  padding: 8px 0;
}
.pending-image-preview[hidden] { display: none; }
.pending-image-card {
  position: relative;
  flex: 0 0 auto;
  width: 74px;
  height: 74px;
  overflow: hidden;
  border: 1px solid #d8d8d8;
  border-radius: 10px;
  background: #f5f5f5;
}
.pending-image-card img {
  width: 100%;
  height: 100%;
  display: block;
  object-fit: cover;
}
.pending-image-remove {
  position: absolute;
  top: 4px;
  right: 4px;
  width: 24px;
  height: 24px;
  border: 0;
  border-radius: 50%;
  color: white;
  background: rgba(0, 0, 0, 0.78);
}
```

```js
function showUploadMessage(message, type = 'info') {
  if (typeof showSyncToast === 'function') {
    showSyncToast(message, type === 'error' ? 'error' : 'success');
  } else {
    console[type === 'error' ? 'error' : 'log'](message);
  }
}

function renderPendingImagePreview() {
  const preview = document.getElementById('pendingImagePreview');
  if (!preview) return;
  preview.replaceChildren();
  preview.hidden = !pendingImageAttachments.length && !pendingImageUploadCount;

  pendingImageAttachments.forEach(image => {
    const card = document.createElement('div');
    card.className = 'pending-image-card';

    const thumbnail = document.createElement('img');
    thumbnail.src = image.previewUrl;
    thumbnail.alt = image.originalName || 'Attached image';

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'pending-image-remove';
    remove.textContent = '×';
    remove.setAttribute('aria-label', `Remove ${image.originalName || 'image'}`);
    remove.addEventListener('click', () => removePendingImage(image.id));

    card.append(thumbnail, remove);
    preview.append(card);
  });

  for (let index = 0; index < pendingImageUploadCount; index += 1) {
    const uploading = document.createElement('div');
    uploading.className = 'pending-image-card';
    uploading.textContent = 'Uploading…';
    preview.append(uploading);
  }
}

function setupTemporaryImageUploads() {
  const button = document.getElementById('attachmentButton');
  const input = document.getElementById('imageUploadInput');
  if (!button || !input) return;
  button.addEventListener('click', () => input.click());
  input.addEventListener('change', handleImageUploadSelection);
}

setupTemporaryImageUploads();
```

## Portal authentication headers

Reuse the portal's existing helper when it has one:

```js
function buildImageAuthHeaders(headers = {}) {
  if (typeof buildPortalAuthHeaders === 'function') {
    return buildPortalAuthHeaders(headers);
  }
  return headers; // production will correctly receive 401 until auth is wired
}
```

For a cookie-based session, normal same-origin `fetch` sends the HttpOnly
cookie automatically. Never read an HttpOnly cookie in JavaScript.

## Validate, read and resize

```js
function isAllowedImage(file) {
  return file && /^image\/(jpeg|png|webp|gif)$/.test(file.type || '');
}

function safeDisplayFileName(value) {
  return String(value || 'image')
    .replace(/[\u0000-\u001f\u007f<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 160) || 'image';
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error || new Error('Unable to read image'));
    reader.readAsDataURL(file);
  });
}

function loadImage(dataUrl) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('The selected file is not a readable image'));
    image.src = dataUrl;
  });
}

async function resizeImageForUpload(file) {
  const sourceUrl = await readFileAsDataUrl(file);
  const image = await loadImage(sourceUrl);
  let width = image.naturalWidth;
  let height = image.naturalHeight;

  if (!width || !height) throw new Error('The selected image has no readable dimensions');
  const scale = Math.min(1, IMAGE_MAX_DIMENSION / Math.max(width, height));
  width = Math.max(1, Math.round(width * scale));
  height = Math.max(1, Math.round(height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('This browser cannot resize the image');
  context.drawImage(image, 0, 0, width, height);

  const resizedDataUrl = canvas.toDataURL('image/jpeg', IMAGE_JPEG_QUALITY);
  return {
    fileName: (file.name || 'image').replace(/\.[^.]+$/, '') + '.jpg',
    fileType: 'image/jpeg',
    base64: resizedDataUrl.split(',')[1] || ''
  };
}
```

Converting to JPEG intentionally removes animation and metadata. If preserving
PNG transparency is important, add a tested PNG branch rather than trusting the
browser's claimed MIME type. The server checks file signatures independently.

## Upload to private R2

```js
async function uploadImageToR2(file) {
  const resized = await resizeImageForUpload(file);
  const response = await fetch('/.netlify/functions/upload-image', {
    method: 'POST',
    credentials: 'same-origin',
    headers: buildImageAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      fileName: resized.fileName,
      fileType: resized.fileType,
      fileData: resized.base64
    })
  });

  const result = await response.json().catch(() => ({}));
  if (response.status === 401) {
    throw new Error('Portal login expired or image authentication is not configured.');
  }
  if (!response.ok) throw new Error(result.error || `Image upload failed: ${response.status}`);
  return result;
}
```

## Selection and previews

```js
async function handleImageUploadSelection(event) {
  const files = Array.from(event.target.files || []);
  event.target.value = '';
  const room = MAX_IMAGES_PER_MESSAGE -
    pendingImageAttachments.length -
    pendingImageUploadCount;

  for (const file of files.slice(0, Math.max(0, room))) {
    if (!isAllowedImage(file)) {
      showUploadMessage(`${file.name}: choose JPG, PNG, WEBP, or GIF.`, 'error');
      continue;
    }
    if (!file.size || file.size > MAX_SOURCE_IMAGE_BYTES) {
      showUploadMessage(`${file.name}: source image is empty or over 20 MB.`, 'error');
      continue;
    }

    pendingImageUploadCount += 1;
    renderPendingImagePreview();
    try {
      const result = await uploadImageToR2(file);
      pendingImageAttachments.push({
        id: `img_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        originalName: safeDisplayFileName(result.originalName || file.name),
        fileType: result.fileType,
        fileKey: result.fileKey,
        fileUrl: result.fileUrl,
        previewUrl: URL.createObjectURL(file)
      });
    } catch (error) {
      console.error('Image upload failed:', error);
      showUploadMessage(error.message || 'Image upload failed.', 'error');
    } finally {
      pendingImageUploadCount -= 1;
      renderPendingImagePreview();
    }
  }
}

function removePendingImage(id) {
  const image = pendingImageAttachments.find(item => item.id === id);
  if (image?.previewUrl) URL.revokeObjectURL(image.previewUrl);
  pendingImageAttachments = pendingImageAttachments.filter(item => item.id !== id);
  renderPendingImagePreview();
}

function clearPendingImages() {
  pendingImageAttachments.forEach(image => {
    if (image.previewUrl) URL.revokeObjectURL(image.previewUrl);
  });
  pendingImageAttachments = [];
  renderPendingImagePreview();
}
```

Use each `previewUrl` only as the thumbnail `img.src`. Never put it in saved
thread state. Render the name with `textContent`, not `innerHTML`.

## Fetch the protected image for the current request

```js
async function protectedImageAsDataUrl(image, signal) {
  const response = await fetch(image.fileUrl, {
    credentials: 'same-origin',
    headers: buildImageAuthHeaders(),
    signal
  });
  if (!response.ok) throw new Error(`Image fetch failed: ${response.status}`);

  const blob = await response.blob();
  if (!/^image\/(jpeg|png|webp|gif)$/.test(blob.type)) {
    throw new Error('Protected upload did not return an image');
  }
  if (blob.size > 4 * 1024 * 1024) throw new Error('Protected image is unexpectedly large');
  return readFileAsDataUrl(blob);
}
```

## Send-flow integration and failure recovery

Before changing UI or thread history:

```js
if (pendingImageUploadCount > 0) {
  showUploadMessage('Please wait for the image upload to finish.', 'error');
  return;
}

const attachedImages = pendingImageAttachments.slice();
if (!messageText.trim() && !attachedImages.length) return;

const userTextForModel = messageText.trim() || 'Please look at the attached image(s).';
const note = attachedImages.length
  ? `[Attached image${attachedImages.length === 1 ? '' : 's'}: ${attachedImages
      .map(image => image.originalName)
      .join(', ')}]`
  : '';
const savedUserText = [messageText.trim(), note].filter(Boolean).join('\n\n');
```

Save/display only `savedUserText`. Build the provider content from
`userTextForModel` and fresh data URLs fetched through the protected route:

```js
const imageDataUrls = await Promise.all(
  attachedImages.map(image => protectedImageAsDataUrl(image, generationSignal))
);
```

Clear pending images only after the request has been accepted into the normal
send flow. If upload retrieval or provider submission fails before that point,
leave the attachments pending so the user can retry. If the existing portal
clears optimistically, restore the copied metadata and typed text in its catch
path.

## Provider content shapes

OpenAI-compatible:

```js
const currentUserContent = [
  { type: 'text', text: userTextForModel },
  ...imageDataUrls.map(url => ({
    type: 'image_url',
    image_url: { url, detail: 'auto' }
  }))
];
```

Anthropic Messages API:

```js
const currentUserContent = [
  ...imageDataUrls.map(dataUrl => {
    const [header, data] = dataUrl.split(',');
    return {
      type: 'image',
      source: {
        type: 'base64',
        media_type: header.match(/^data:([^;]+);base64$/)?.[1] || 'image/jpeg',
        data
      }
    };
  }),
  { type: 'text', text: userTextForModel }
];
```

Attach multipart content only to the current user turn. Historical turns must
remain text-only unless the portal deliberately implements persistent vision.

## Persistence rules

Persist:

- user text;
- an attachment note or safe display names;
- optionally the R2 object key as short-lived UI metadata.

Never persist:

- base64;
- data URLs;
- Blob/object URLs;
- R2 credentials;
- private image bytes in IndexedDB, cloud sync, vector memory or summaries.

## Required tests

- unauthenticated upload and retrieval return 401;
- path traversal and malformed keys return 400;
- empty, oversized and fake-image payloads are rejected;
- real JPG/PNG/WEBP/GIF signatures are recognised;
- returned objects use `Cache-Control: private, no-store`;
- one and four images work; five is blocked;
- remove-before-send revokes the preview URL;
- provider failure leaves text and attachments retryable;
- refresh contains no `data:image`, base64, or `blob:` values in saved state;
- text-only chat, thread switching, sync and memory still work.
