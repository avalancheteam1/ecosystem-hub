# Image uploads

- Files go to Cloudflare R2 via the S3 API (`src/lib/storage/`). Local development without a bucket writes to `public/uploads/` (the `local` provider). Env vars: `STORAGE_*`.
- Every image kind is registered in `src/lib/image-kinds.ts` (aspect, max px, max bytes, category).
- Upload with `<ImageUploadField kind ownerId>` (pick, crop, `uploadImage` action, URL). The server re-validates magic bytes and the exact aspect (`validateImageBuffer`).
- Keys are `category/ownerId/<uuid>.ext`. **Saving a form must check that the URL is an own upload**: `isOwnUpload(url, category, ownerId)`. Never accept hotlinked image URLs.
- **Adding a kind**: register it, add its owner check to `authorizeOwner` in `src/lib/upload-actions.ts`, and check ownership where it is saved.
- Orphans from cancelled forms stay in the bucket: harmless, the keys are unguessable.
