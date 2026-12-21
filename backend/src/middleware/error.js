/**
 * Error handling:
 *
 *   The last two middlewares in the app. `notFoundHandler` answers unknown
 *   routes; `errorHandler` turns every thrown error into `{ error: message }`.
 *   HttpErrors keep their status and message; multer, Mongoose validation,
 *   duplicate-key and malformed / oversized JSON-body errors become readable
 *   400/409/413s; anything else is logged and answered as a generic 500 so
 *   internals never reach the client.
 */
const multer = require('multer');
const mongoose = require('mongoose');
const { HttpError } = require('../utils/httpError');
const { removeUpload, MAX_BYTES } = require('./upload');

/** 404 for any route nothing else matched. */
function notFoundHandler(req, res) {
  res.status(404).json({ error: `Route not found: ${req.method} ${req.path}` });
}

/** Final error handler; Express 5 sends rejected async handlers here too. */
// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, _next) {
  // A request that failed after multer saved its file must not leave it behind.
  if (req.file) removeUpload(req.file.filename);

  // Half-sent file stream: nothing sensible left to answer with.
  if (res.headersSent) return res.destroy();
  // A file route may have set its type and caching already; an error must
  // be sent as JSON and never cached (or the browser keeps the 404).
  res.removeHeader('Content-Type');
  res.removeHeader('Content-Length');
  res.set('Cache-Control', 'no-store');

  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });

  if (err instanceof multer.MulterError) {
    const message = err.code === 'LIMIT_FILE_SIZE' ? `File must be ${MAX_BYTES / (1024 * 1024)} MB or smaller` : err.message;
    return res.status(400).json({ error: message });
  }

  if (err instanceof mongoose.Error.ValidationError) {
    const first = Object.values(err.errors)[0];
    return res.status(400).json({ error: first ? first.message : 'Invalid data' });
  }

  if (err?.code === 11000) {
    const field = Object.keys(err.keyValue || {})[0] || 'value';
    return res.status(409).json({ error: `That ${field} is already in use by another account` });
  }

  if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: 'Malformed JSON body' });

  if (err?.type === 'entity.too.large') return res.status(413).json({ error: 'Request body is too large' });

  console.error('[error]', err);
  return res.status(500).json({ error: 'Something went wrong. Please try again.' });
}

module.exports = { notFoundHandler, errorHandler };
