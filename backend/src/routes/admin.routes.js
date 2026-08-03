const express = require('express');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { listArtisans, getArtisanById } = require('../controllers/admin.controller');

const router = express.Router();

router.get('/', requireAuth, requireAdmin, listArtisans);
router.get('/:id', requireAuth, requireAdmin, getArtisanById);

module.exports = router;
