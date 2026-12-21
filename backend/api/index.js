/**
 * Vercel entry point:
 *
 *   ALL /*   every path (see vercel.json rewrites) -> the Express app (src/app.js)
 *
 *   Serverless counterpart of src/server.js: no `listen()`, no signal
 *   handling. The app is built once per warm instance, and each request
 *   first awaits the shared MongoDB connection, which is opened on the
 *   first request and reused after that. If the database can't be reached
 *   the request gets a JSON 503 instead of crashing the function.
 */
const connectDB = require('../src/config/db');
const createApp = require('../src/app');

const app = createApp();

/**
 * Handle one request: make sure the database is connected, then hand off to Express.
 * @param {import('http').IncomingMessage} req
 * @param {import('http').ServerResponse} res
 */
module.exports = async function handler(req, res) {
  try {
    await connectDB();
  } catch (err) {
    console.error('[db] could not connect:', err.message);
    res.statusCode = 503;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ error: 'Database is unavailable. Please try again shortly.' }));
    return;
  }
  return app(req, res);
};
