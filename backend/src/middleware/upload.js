/**
 * File uploads (multer + storage driver):
 *
 *   `uploadBill`  — a single file in the `bill` field: a JPEG, PNG, WebP, HEIC
 *                   image or a PDF, at most 4 MB (receipts).
 *   `uploadImage` — a single file in the `image` field: an image only (no PDF),
 *                   at most 4 MB (an event's group photo).
 *   `removeUpload` — delete a stored file; files already gone are ignored.
 *   `sendUpload`   — stream a stored file back as the response body.
 *
 *   Two storage drivers, picked once at boot:
 *     blob  — when BLOB_READ_WRITE_TOKEN or BLOB_STORE_ID is set (a Blob
 *             store connected on Vercel, or pulled locally): files go to a
 *             *private* Vercel Blob store under `uploads/<random name>` and
 *             are only ever read back by the API, never linked directly.
 *     disk  — otherwise (local dev): files go to backend/uploads/.
 *   Either way the stored name is random, so the original name never reaches
 *   a path, and routes keep only that name in `req.file.filename`.
 *
 *   The 4 MB cap keeps a whole multipart request under Vercel's 4.5 MB
 *   request-body limit for serverless functions.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { Readable } = require('stream');
const multer = require('multer');
const { badRequest, notFound } = require('../utils/httpError');

const UPLOAD_DIR = path.join(__dirname, '..', '..', 'uploads');
const BLOB_PREFIX = 'uploads/';
const MAX_BYTES = 4 * 1024 * 1024;
// A connected Blob store provides either a read-write token or, on newer
// stores, BLOB_STORE_ID; the SDK then signs requests with Vercel's OIDC token,
// which exists on Vercel itself or locally after `vercel env pull`.
const HAS_OIDC = Boolean(process.env.VERCEL || process.env.VERCEL_OIDC_TOKEN);
const USE_BLOB = Boolean(process.env.BLOB_READ_WRITE_TOKEN || (process.env.BLOB_STORE_ID && HAS_OIDC));

if (process.env.VERCEL && !USE_BLOB) {
  console.warn('[upload] no Blob store connected (BLOB_READ_WRITE_TOKEN / BLOB_STORE_ID): uploads will fail on Vercel');
}

const IMAGE_TYPES = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/heic': '.heic',
  'image/heif': '.heif',
};
const ALLOWED = { ...IMAGE_TYPES, 'application/pdf': '.pdf' };

/**
 * A fresh random file name with the extension for its mime type.
 * @param {string} mimeType
 * @returns {string}
 */
function randomName(mimeType) {
  return crypto.randomBytes(16).toString('hex') + (ALLOWED[mimeType] || '');
}

let storage;

/**
 * Multer storage for the active driver. Built lazily so the disk driver's
 * folder is only created when it is actually used (Vercel's disk is read-only).
 * @returns {import('multer').StorageEngine}
 */
function getStorage() {
  if (storage) return storage;
  if (USE_BLOB) {
    storage = multer.memoryStorage();
  } else {
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
    storage = multer.diskStorage({
      destination: UPLOAD_DIR,
      filename: (_req, file, cb) => cb(null, randomName(file.mimetype)),
    });
  }
  return storage;
}

/** The Vercel Blob SDK, loaded only by the blob driver. */
function blob() {
  return require('@vercel/blob');
}

/**
 * After multer (blob driver only): push the in-memory file to Blob storage
 * and give it a `filename`, so routes see the same shape as on disk.
 * @type {import('express').RequestHandler}
 */
async function persistToBlob(req, _res, next) {
  if (!USE_BLOB || !req.file) return next();
  const filename = randomName(req.file.mimetype);
  await blob().put(BLOB_PREFIX + filename, req.file.buffer, {
    access: 'private',
    contentType: req.file.mimetype,
    addRandomSuffix: false,
  });
  req.file.filename = filename;
  req.file.buffer = undefined; // free the memory now that it is stored
  next();
}

/**
 * Build a single-file upload handler: multer, then the storage step.
 * @param {string} field       multipart field name to read the file from
 * @param {Record<string,string>} types  allowed mime types -> file extension
 * @param {string} message     error shown when the type is not allowed
 * @returns {import('express').RequestHandler[]}
 */
function singleUpload(field, types, message) {
  /** Multer for this field, created on first use so storage stays lazy. */
  let handler;
  const parse = (req, res, next) => {
    handler ??= multer({
      storage: getStorage(),
      limits: { fileSize: MAX_BYTES, files: 1 },
      fileFilter: (_req, file, cb) => {
        if (types[file.mimetype]) cb(null, true);
        else cb(badRequest(message));
      },
    }).single(field);
    handler(req, res, next);
  };
  return [parse, persistToBlob];
}

const uploadBill = singleUpload('bill', ALLOWED, 'Bill must be an image (JPG, PNG, WebP, HEIC) or a PDF');
const uploadImage = singleUpload('image', IMAGE_TYPES, 'Photo must be an image (JPG, PNG, WebP, HEIC)');

/**
 * Delete a stored file by its stored name; never throws.
 * @param {string|undefined} filename
 */
async function removeUpload(filename) {
  if (!filename) return;
  const name = path.basename(filename);
  try {
    if (USE_BLOB) await blob().del(BLOB_PREFIX + name);
    else await fs.promises.unlink(path.join(UPLOAD_DIR, name));
  } catch (err) {
    if (err.code !== 'ENOENT') console.warn('[upload] could not delete', filename, err.message);
  }
}

/**
 * Stream a stored file as the response. The caller sets Content-Type and
 * caching first; a missing file becomes a 404 with `missingMessage`.
 * @param {import('express').Response} res
 * @param {string} filename          stored name
 * @param {string} missingMessage    error text when the file is gone
 */
async function sendUpload(res, filename, missingMessage) {
  const name = path.basename(filename);

  if (!USE_BLOB) {
    return new Promise((resolve, reject) => {
      res.sendFile(path.join(UPLOAD_DIR, name), (err) => {
        if (!err) resolve();
        else reject(res.headersSent ? err : notFound(missingMessage));
      });
    });
  }

  const result = await blob().get(BLOB_PREFIX + name, { access: 'private' });
  if (!result || result.statusCode !== 200) throw notFound(missingMessage);
  res.set('Content-Length', String(result.blob.size));
  await new Promise((resolve, reject) => {
    Readable.fromWeb(result.stream).on('error', reject).pipe(res).on('finish', resolve).on('error', reject);
  });
}

module.exports = { uploadBill, uploadImage, removeUpload, sendUpload, MAX_BYTES };
