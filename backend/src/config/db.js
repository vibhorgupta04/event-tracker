/**
 * MongoDB connection:
 *
 *   One shared Mongoose connection for the whole process. The server only
 *   starts listening after `connectDB` resolves, so no request ever reaches a
 *   route before the database is ready.
 */
const mongoose = require('mongoose');
const env = require('./env');

/**
 * Open the connection and wire up lifecycle logging.
 * @returns {Promise<typeof mongoose>}
 */
async function connectDB() {
  mongoose.set('strictQuery', true);

  mongoose.connection.on('disconnected', () => console.warn('[db] disconnected'));
  mongoose.connection.on('reconnected', () => console.log('[db] reconnected'));

  await mongoose.connect(env.mongoUri, { serverSelectionTimeoutMS: 10000 });
  console.log(`[db] connected to "${mongoose.connection.name}"`);
  return mongoose;
}

module.exports = connectDB;
