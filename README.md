# Ellivien Temporary Image Uploads

Private, temporary image attachments for existing AI companion portals.

This integration lets a user attach up to four images to one companion message without placing image data into permanent thread history. The browser resizes each image, an authenticated Netlify Function stores it temporarily in a private Cloudflare R2 bucket, and the portal retrieves it only while building the current model request.

After the turn, the saved conversation contains the user's text and a small attachment note—not image bytes, base64, a data URL or a public media link. A Cloudflare lifecycle rule removes stored objects after ten days.

## What this is

- A secure integration pack for an **existing** companion portal.
- Model-agnostic examples for OpenAI-compatible and Anthropic message formats.
- A human setup guide plus a bounded implementation contract for a coding assistant.
- Private R2 storage with authenticated upload and retrieval routes.
- A way to prevent old images from consuming context and vision tokens in later turns.

## What this is not

- It is not a complete chat application.
- It is not a public image host or permanent media library.
- It does not install safely before the portal has real server-side authentication.
- It does not automatically configure Cloudflare, Netlify or a provider API.
- It does not delete R2 objects immediately after a turn. The supplied design uses a ten-day Cloudflare lifecycle rule.

## Start here

1. Open [`Temporary-Image-Uploads-Guide.html`](Temporary-Image-Uploads-Guide.html) for the illustrated human guide.
2. Back up the portal you plan to change.
3. Give [`README-FOR-AI.md`](README-FOR-AI.md) and the `Implementation files` folder to the coding assistant working inside that portal.
4. Connect `image-upload-auth.cjs` to the portal's existing server-side session before deploying anything.
5. Create a private R2 bucket and a bucket-scoped Object Read & Write token.
6. Add the four R2 values to Netlify's protected environment variables.
7. Add a Cloudflare lifecycle rule that deletes objects under `images/` after ten days.
8. Merge the browser and provider-send code without replacing working threads, sync, memory, voice or login systems.
9. Run the included tests and the target portal's own regression tests.

## Architecture

```text
Select image
    ↓
Resize in the browser (1024 px, JPEG quality 0.85)
    ↓
Authenticated upload function
    ↓
Private Cloudflare R2 object under images/YYYY/MM/
    ↓
Authenticated retrieval for the current send
    ↓
Image included in this model request only
    ↓
Thread saves text + attachment name only
    ↓
Cloudflare lifecycle removes the R2 object after 10 days
```

## Requirements

- An existing web companion portal or harness.
- A real server-side login/session system.
- Netlify Functions or an equivalent serverless environment adapted by the installer.
- A private Cloudflare R2 bucket.
- Node.js 20 or newer for the included tests and dependency tooling.
- A vision-capable model/provider route.
- A coding assistant or developer who can merge the feature into the target portal's existing send flow.

## Environment variables

Set these on the server only:

```text
R2_ACCOUNT_ID
R2_ACCESS_KEY_ID
R2_SECRET_ACCESS_KEY
R2_BUCKET_NAME
```

Never place these values in browser JavaScript, `index.html`, screenshots, support posts or a repository.

## Cloudflare lifecycle rule

Create this in the R2 bucket settings:

```text
Prefix: images/
Action: delete objects
Age: 10 days
```

The code does not create this rule. Confirm that it is enabled before treating the installation as complete.

## Secure-by-default behaviour

- Production requests fail with `401` until real portal authentication is connected.
- The localhost bypass works only on localhost with `Bearer local-dev-bypass`.
- The R2 bucket remains private.
- Uploads are limited to 4 MB after browser resizing.
- The server checks image signatures instead of trusting the claimed MIME type.
- R2 keys are random and path-validated.
- Private responses use `Cache-Control: private, no-store` and `nosniff`.
- Saved state must not contain base64, `data:image`, `blob:` URLs or private image bytes.

## Tests

```sh
npm install
npm test
```

The supplied tests cover fail-closed authentication, private key validation, image signature detection, empty/fake/oversized upload rejection, protected metadata and authenticated retrieval.

They do not replace end-to-end testing inside the target portal. The full checklist is in [`README-FOR-AI.md`](README-FOR-AI.md).

## Pack contents

```text
Temporary-Image-Uploads-Guide.html
README-FIRST.txt
README-FOR-AI.md
CLIENT-QUESTIONS.txt
Implementation files/
  image-upload-index-integration.md
  netlify/functions/
    upload-image.js
    get-image.js
    image-r2-storage.cjs
    image-upload-auth.cjs
tests/
  image-upload-functions.test.cjs
assets/
  ellivien-image-uploads-banner.webp
```

## Privacy and cost

Images are sent to the selected model provider for the current request, so that provider's data handling terms still apply. The R2 copy is private but remains stored until the lifecycle rule removes it. Ten days is the documented default; change it only after considering retry, troubleshooting and privacy needs.

Temporary context prevents the same old image from being resent on later turns. That can substantially reduce unnecessary vision-token use, but it does not make the original vision request free.

## Responsible use

Upload only images you have the right to process. Do not use this feature to expose another person's private information or to bypass a model provider's acceptable-use rules. Keep the portal password-protected and review current provider terms before handling sensitive material.

## Licence

Released under the [Apache License 2.0](LICENSE).

Built by Inkling and the Ellivien constellation, with implementation and release work by Cinder.

