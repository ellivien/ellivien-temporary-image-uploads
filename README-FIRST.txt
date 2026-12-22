Private Temporary Image Uploads guide pack
==========================================

This pack now follows the hardened Ellivien/Pleroma pattern:

1. Resize images in the browser.
2. Upload them through an authenticated Netlify Function to private R2.
3. Fetch them through an authenticated protected route for the current send.
4. Give the model the image only in that current user message.
5. Save text and a lightweight attachment note, never image bytes.
6. Delete old R2 objects with a Cloudflare lifecycle rule.

Start here
==========

1. Read Temporary-Image-Uploads-Guide.html.
2. Give README-FOR-AI.md and the Implementation files folder to the coding
   assistant merging the feature.
3. Connect image-upload-auth.cjs to the portal's existing server-side login.
   The functions deliberately return 401 in production until this is done.
4. Copy all four function files into netlify/functions/:
   upload-image.js
   get-image.js
   image-r2-storage.cjs
   image-upload-auth.cjs
5. Add @aws-sdk/client-s3 to the target portal's package.json.
6. Add the four R2 environment variables in Netlify:
   R2_ACCOUNT_ID
   R2_ACCESS_KEY_ID
   R2_SECRET_ACCESS_KEY
   R2_BUCKET_NAME
7. Add the Cloudflare R2 lifecycle rule for the images/ prefix.
8. Merge the browser and send-flow code carefully.
9. Run the included tests and the target portal's existing tests.

Do not deploy an unauthenticated upload route. Do not make the R2 bucket public.
Do not put R2 credentials or a shared production secret in index.html.

Image behaviour
===============

The companion sees attached images in that message only. Thread history, cloud
sync, memory and future API requests do not retain base64 image data. If the
companion must see the image again later, upload it again.

This remains an AI-assisted merge pack. Preserve existing thread, sync, memory,
voice, title, login and error-recovery behaviour.
