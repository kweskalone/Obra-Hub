const express = require('express');
const { requireAuth } = require('../middleware/auth');
const { getMe, updateMe, getBySlug } = require('../controllers/artisan.controller');

const router = express.Router();

router.get('/me', requireAuth, getMe);
router.patch('/me', requireAuth, updateMe);
router.get('/:slug', getBySlug);

module.exports = router;
