/**
 * MongoDB connection:
 *
 *   One shared Mongoose connection for the whole process. `connectDB` is
 *   idempotent: every caller gets the same in-flight or finished connection,
 *   so it is safe to call once per request. That matters on Vercel, where
 *   each warm function instance reuses its connection across requests
 *   instead of opening a new one (which would exhaust Atlas's free-tier
 *   connection limit). A failed attempt is forgotten so the next call retries.
 *
 *   The long-running server (server.js) calls it once before listening, so
 *   no request reaches a route before the database is ready.
 */
const mongoose = require('mongoose');
const env = require('./env');

/** @type {Promise<typeof mongoose> | null} */
let connecting = null;

/**
 * Open the connection (or reuse the existing one) and wire up lifecycle logging.
 * @returns {Promise<typeof mongoose>}
 */
function connectDB() {
  if (connecting) return connecting;

  mongoose.set('strictQuery', true);
  mongoose.connection.removeAllListeners('disconnected').removeAllListeners('reconnected');
  mongoose.connection.on('disconnected', () => console.warn('[db] disconnected'));
  mongoose.connection.on('reconnected', () => console.log('[db] reconnected'));

  connecting = mongoose
    .connect(env.mongoUri, {
      serverSelectionTimeoutMS: 10000,
      // Serverless instances each hold their own pool; keep it small.
      maxPoolSize: process.env.VERCEL ? 5 : 100,
    })
    .then(() => {
      console.log(`[db] connected to "${mongoose.connection.name}"`);
      return mongoose;
    })
    .catch((err) => {
      connecting = null;
      throw err;
    });

  return connecting;
}

module.exports = connectDB;
