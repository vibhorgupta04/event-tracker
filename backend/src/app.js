/**
 * Express app:
 *
 *   GET  /health          liveness + database state
 *   /auth                 one-time-code sign-in            (routes/auth.js)
 *   /categories           expense categories               (routes/categories.js)
 *   /me                   profile and account              (routes/users.js)
 *   /events               events and their people          (routes/events.js)
 *   /invites              invites I received, accept/decline  (routes/invites.js)
 *   /relations            friends, blocks and reports      (routes/relations.js)
 *   /events/:id/expenses, /expenses/:id                     (routes/expenses.js)
 *
 * Built separately from server.js so it can be imported by tests without
 * opening a port. Every response is JSON except the bill and photo streams.
 */
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const mongoose = require('mongoose');
const env = require('./config/env');
const { notFoundHandler, errorHandler } = require('./middleware/error');

/**
 * Build a configured Express application.
 * @returns {import('express').Express}
 */
function createApp() {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', 1); // correct client IPs for rate limiting behind one proxy
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(cors());
  app.use(express.json({ limit: '100kb' }));
  app.use(morgan(env.isProd ? 'combined' : 'dev'));

  app.get('/health', (_req, res) => {
    res.json({ ok: true, db: mongoose.connection.readyState === 1 ? 'up' : 'down' });
  });

  app.use('/auth', require('./routes/auth'));
  app.use('/categories', require('./routes/categories'));
  app.use('/me', require('./routes/users'));
  app.use('/events', require('./routes/events'));
  app.use('/invites', require('./routes/invites'));
  app.use('/relations', require('./routes/relations'));
  app.use('/', require('./routes/expenses'));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

module.exports = createApp;
