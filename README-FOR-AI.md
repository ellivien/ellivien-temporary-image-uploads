# Private temporary image uploads — implementation contract

## Outcome

Add a small multi-image attachment control to an existing companion portal,
using the same hardened architecture as the current Ellivien/Pleroma portal:

- resize in the browser to a 1024 px JPEG before upload;
- authenticate both upload and retrieval;
- store random private keys under `images/YYYY/MM/`;
- keep the R2 bucket private;
- fetch the protected object only for the current model request;
- persist only text and an attachment note;
- keep failed sends retryable;
- delete R2 objects with a lifecycle rule.

Do not rewrite the whole chat system. Preserve working threads, sync, memory,
voice, titles, provider calls and login.

## Files to merge

- `Temporary-Image-Uploads-Guide.html` — human setup and security guide
- `Implementation files/image-upload-index-integration.md` — browser/send code
- `Implementation files/netlify/functions/upload-image.js`
- `Implementation files/netlify/functions/get-image.js`
- `Implementation files/netlify/functions/image-r2-storage.cjs`
- `Implementation files/netlify/functions/image-upload-auth.cjs`
- `tests/image-upload-functions.test.cjs`

## Authentication is mandatory

The functions fail closed. If `portal-auth-common.cjs` exists beside them and
exports `isAuthorisedPortalRequest`, the adapter uses it. Otherwise replace
`isAuthorisedImageRequest` with the target portal's server-side session check.

Do not solve authentication by embedding a token in public JavaScript. Do not
rely on an obscure URL. Keep the local-development bypass restricted to
localhost and `Bearer local-dev-bypass`.

## R2 and environment

Required Netlify variables:

```text
R2_ACCOUNT_ID
R2_ACCESS_KEY_ID
R2_SECRET_ACCESS_KEY
R2_BUCKET_NAME
```

Use bucket-scoped Object Read & Write credentials. Keep the bucket private.
Create a Cloudflare lifecycle rule:

```text
Prefix: images/
Action: delete objects
Age: 10 days
```

The lifecycle rule is Cloudflare configuration; it is not created by the code.

## Data and size contract

- source file: image only, maximum 20 MB in the browser;
- resized upload: 1024 px maximum dimension, JPEG quality 0.85;
- decoded server upload: maximum 4 MB;
- maximum four images per message by default;
- server verifies image magic bytes instead of trusting browser MIME;
- private responses use `Cache-Control: private, no-store` and `nosniff`;
- object keys are random and path-validated.

Netlify's buffered request limit is 6 MB. Base64 adds roughly 33%, so a nominal
10 MB JSON upload cannot work reliably. Keep the supplied 4 MB server limit.

## Persistence contract

Never save any of these into thread history, cloud sync, IndexedDB, memory,
summaries or later provider requests:

- base64;
- `data:image` URLs;
- `blob:` preview URLs;
- image bytes;
- R2 credentials.

Save the text and a plain note such as:

```text
[Attached images: kitchen.jpg, diagram.png]
```

The browser may keep protected R2 metadata long enough to retry the current
send. After a successful handoff to the provider flow, revoke preview URLs and
clear pending attachments.

## Failure behaviour

- block Send while an upload is running;
- retain typed text and completed attachments if protected retrieval fails;
- retain or restore them if the provider request fails;
- show a specific login/authentication message for HTTP 401;
- do not expose raw server/R2 error details to the browser;
- never silently send text while dropping a failed image.

## Provider integration

Fetch each protected R2 image with the portal's authenticated helper, convert
the returned Blob to a data URL in memory, and add it only to the current user
message.

Use OpenAI-compatible `image_url` parts or Anthropic base64 image parts as
shown in the integration guide. Do not add old image parts to rolling history.

## Verification

Run:

```sh
node --test tests/image-upload-functions.test.cjs
```

Then test the complete portal:

1. text-only send;
2. one image;
3. four images;
4. fifth image blocked;
5. remove before send;
6. wrong type, fake image, empty and oversized file;
7. logged-out upload and retrieval;
8. provider failure and retry;
9. refresh and thread switch;
10. inspect saved/synced state for `data:image`, base64 and `blob:`;
11. confirm R2 keys use `images/YYYY/MM/`;
12. confirm the Cloudflare lifecycle rule is enabled.
