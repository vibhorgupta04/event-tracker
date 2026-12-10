/**
 * Bill uploads (multer):
 *
 *   Accepts a single file in the `bill` field of a multipart request: a JPEG,
 *   PNG, WebP, HEIC image or a PDF, at most 10 MB. Files are written to
 *   /uploads under a random name so the original name never touches the disk
 *   path. `removeUpload` deletes a stored file and ignores files already gone.
 */
const fs = require('fs/promises');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const { badRequest } = require('../utils/httpError');

const UPLOAD_DIR = path.join(__dirname, '..', '..', 'uploads');
const MAX_BYTES = 10 * 1024 * 1024;

const ALLOWED = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/heic': '.heic',
  'image/heif': '.heif',
  'application/pdf': '.pdf',
};

const storage = multer.diskStorage({
  destination: UPLOAD_DIR,
  filename: (_req, file, cb) => cb(null, crypto.randomBytes(16).toString('hex') + ALLOWED[file.mimetype]),
});

const uploadBill = multer({
  storage,
  limits: { fileSize: MAX_BYTES, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED[file.mimetype]) cb(null, true);
    else cb(badRequest('Bill must be an image (JPG, PNG, WebP, HEIC) or a PDF'));
  },
}).single('bill');

/**
 * Delete a stored bill file by its on-disk name.
 * @param {string|undefined} filename
 */
async function removeUpload(filename) {
  if (!filename) return;
  try {
    await fs.unlink(path.join(UPLOAD_DIR, path.basename(filename)));
  } catch (err) {
    if (err.code !== 'ENOENT') console.warn('[upload] could not delete', filename, err.message);
  }
}

/**
 * Absolute path of a stored bill, for streaming it back.
 * @param {string} filename
 * @returns {string}
 */
function uploadPath(filename) {
  return path.join(UPLOAD_DIR, path.basename(filename));
}

module.exports = { uploadBill, removeUpload, uploadPath, MAX_BYTES };
