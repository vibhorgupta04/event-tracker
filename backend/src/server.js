/**
 * Entry point:
 *
 *   Connects to MongoDB, then starts listening. Binds to 0.0.0.0 so a phone
 *   on the same Wi-Fi can reach the API at http://<your-LAN-IP>:PORT.
 *   SIGINT / SIGTERM close the HTTP server and the database cleanly.
 */
const env = require('./config/env');
const connectDB = require('./config/db');
const createApp = require('./app');
const mongoose = require('mongoose');

/** Start the API; exits with code 1 if the database is unreachable. */
async function start() {
  try {
    await connectDB();
  } catch (err) {
    console.error('[db] could not connect:', err.message);
    process.exit(1);
  }

  const server = createApp().listen(env.port, '0.0.0.0', () => {
    console.log(`[api] listening on http://localhost:${env.port} (${env.nodeEnv})`);
  });

  /** Stop accepting requests, finish in-flight ones, then close the DB. */
  const shutdown = (signal) => {
    console.log(`[api] ${signal} received, shutting down`);
    server.close(async () => {
      await mongoose.connection.close();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

start();
