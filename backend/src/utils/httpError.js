/**
 * HttpError:
 *
 *   An Error that carries the HTTP status to answer with. Throw it anywhere in
 *   a route (Express 5 forwards rejected promises to the error handler) and the
 *   client gets `{ error: message }` with that status.
 */
class HttpError extends Error {
  /**
   * @param {number} status   HTTP status code, e.g. 400, 404
   * @param {string} message  safe to show to the user
   */
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/** Shorthands for the statuses the routes use. */
const badRequest = (msg = 'Bad request') => new HttpError(400, msg);
const unauthorized = (msg = 'Please sign in again') => new HttpError(401, msg);
const notFound = (msg = 'Not found') => new HttpError(404, msg);
const tooMany = (msg = 'Too many attempts, try again later') => new HttpError(429, msg);

module.exports = { HttpError, badRequest, unauthorized, notFound, tooMany };
