const express = require('express');
const { requireAuth } = require('../middleware/auth');
const { getMe, updateMe, getBySlug, browseArtisans } = require('../controllers/artisan.controller');

const router = express.Router();

router.get('/', browseArtisans);
router.get('/me', requireAuth, getMe);
router.patch('/me', requireAuth, updateMe);
router.get('/:slug', getBySlug);

module.exports = router;
