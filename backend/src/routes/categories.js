/**
 * Categories (public, no session needed):
 *
 *   GET /categories     [{ key, label, icon, color }]
 *
 * The app ships a copy of this list so it works offline; this route keeps
 * the two in step and lets clients discover new categories.
 */
const express = require('express');
const { CATEGORIES } = require('../utils/categories');

const router = express.Router();

/** GET /categories — the fixed category list. */
router.get('/', (_req, res) => {
  res.set('Cache-Control', 'public, max-age=86400');
  res.json({ categories: CATEGORIES });
});

module.exports = router;
