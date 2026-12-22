# Release checklist

- [x] `npm test` passes (7/7 on 22 December 2026).
- [x] Secret scan finds no real credentials, account IDs, private email addresses or client URLs.
- [x] The human guide references its local WebP banner and contains no embedded base64 asset.
- [x] All relative links and local assets referenced by `README.md` and the human guide resolve.
- [x] Production authentication still fails closed until integrated.
- [x] The ten-day lifecycle rule is described consistently in every guide.
- [ ] Apache-2.0 is selected when the GitHub repository is created.
- [ ] GitHub private vulnerability reporting is enabled if available.
- [ ] Repository description explains that this is an integration for existing companion portals.
- [x] A clean copied release tree passes all included tests.
- [ ] A fresh clone completes `npm install` against the public npm registry and passes `npm test`.
- [ ] The first release is tagged `v1.0.0`.

Suggested repository name: `ellivien-temporary-image-uploads`

Suggested description: `Private, temporary R2-backed image attachments for existing AI companion portals.`

