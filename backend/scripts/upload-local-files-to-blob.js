/**
 * One-off migration: local uploads -> Vercel Blob
 *
 *   node scripts/upload-local-files-to-blob.js
 *
 *   Copies every file in backend/uploads/ into the private Blob store at
 *   `uploads/<same name>`, which is where the API looks for it when
 *   BLOB_READ_WRITE_TOKEN is set. Use it once after switching a database
 *   that already has bills / photos uploaded through a local server.
 *   Stored names are unchanged, so no database records need editing.
 *   Safe to re-run: existing blobs are overwritten with the same bytes.
 *
 *   Needs Blob credentials in the environment or in backend/.env: either
 *   BLOB_READ_WRITE_TOKEN, or BLOB_STORE_ID + VERCEL_OIDC_TOKEN (both come
 *   from `vercel env pull`; the OIDC token expires after about 12 hours).
 */
const fs = require('fs');
const path = require('path');

// .env.local is what `vercel env pull` writes; it wins over .env.
require('dotenv').config({
  quiet: true,
  path: [path.join(__dirname, '..', '.env.local'), path.join(__dirname, '..', '.env')],
});
const { put } = require('@vercel/blob');

const UPLOAD_DIR = path.join(__dirname, '..', 'uploads');
const TYPES = {
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.heic': 'image/heic',
  '.heif': 'image/heif',
  '.pdf': 'application/pdf',
};

/** Upload every local file and report what happened; exits 1 on any failure. */
async function main() {
  const token = process.env.BLOB_READ_WRITE_TOKEN || '';
  const oidc = process.env.BLOB_STORE_ID && process.env.VERCEL_OIDC_TOKEN;
  if (!token.startsWith('vercel_blob_rw_') && !oidc) {
    console.error(
      'No Blob credentials. In backend/ run `vercel link` then `vercel env pull` (writes .env.local with\n' +
        'BLOB_STORE_ID + VERCEL_OIDC_TOKEN or BLOB_READ_WRITE_TOKEN), or put\n' +
        'BLOB_READ_WRITE_TOKEN=vercel_blob_rw_... in backend/.env.'
    );
    process.exit(1);
  }

  const files = fs.readdirSync(UPLOAD_DIR).filter((f) => !f.startsWith('.'));
  console.log(`Uploading ${files.length} file(s) from ${UPLOAD_DIR}`);

  let failed = 0;
  for (const name of files) {
    try {
      await put(`uploads/${name}`, fs.readFileSync(path.join(UPLOAD_DIR, name)), {
        access: 'private',
        contentType: TYPES[path.extname(name).toLowerCase()] || 'application/octet-stream',
        addRandomSuffix: false,
        allowOverwrite: true,
      });
      console.log('  ok  ', name);
    } catch (err) {
      failed += 1;
      console.log('  FAIL', name, err.message);
    }
  }

  console.log(failed ? `${failed} failed` : 'Done.');
  process.exit(failed ? 1 : 0);
}

main();
