/**
 * File uploads (multer):
 *
 *   `uploadBill`  — a single file in the `bill` field: a JPEG, PNG, WebP, HEIC
 *                   image or a PDF, at most 10 MB (receipts).
 *   `uploadImage` — a single file in the `image` field: an image only (no PDF),
 *                   at most 10 MB (an event's group photo).
 *
 *   Files are written to /uploads under a random name so the original name
 *   never touches the disk path. `removeUpload` deletes a stored file and
 *   ignores files already gone.
 */
const fs = require('fs/promises');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const { badRequest } = require('../utils/httpError');

const UPLOAD_DIR = path.join(__dirname, '..', '..', 'uploads');
const MAX_BYTES = 10 * 1024 * 1024;

const IMAGE_TYPES = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/heic': '.heic',
  'image/heif': '.heif',
};
const ALLOWED = { ...IMAGE_TYPES, 'application/pdf': '.pdf' };

const storage = multer.diskStorage({
  destination: UPLOAD_DIR,
  filename: (_req, file, cb) => cb(null, crypto.randomBytes(16).toString('hex') + (ALLOWED[file.mimetype] || '')),
});

/**
 * Build a single-file multer handler.
 * @param {string} field       multipart field name to read the file from
 * @param {Record<string,string>} types  allowed mime types -> file extension
 * @param {string} message     error shown when the type is not allowed
 */
function singleUpload(field, types, message) {
  return multer({
    storage,
    limits: { fileSize: MAX_BYTES, files: 1 },
    fileFilter: (_req, file, cb) => {
      if (types[file.mimetype]) cb(null, true);
      else cb(badRequest(message));
    },
  }).single(field);
}

const uploadBill = singleUpload('bill', ALLOWED, 'Bill must be an image (JPG, PNG, WebP, HEIC) or a PDF');
const uploadImage = singleUpload('image', IMAGE_TYPES, 'Photo must be an image (JPG, PNG, WebP, HEIC)');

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

module.exports = { uploadBill, uploadImage, removeUpload, uploadPath, MAX_BYTES };
