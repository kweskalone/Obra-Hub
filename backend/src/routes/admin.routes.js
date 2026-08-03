const express = require('express');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { listArtisans } = require('../controllers/admin.controller');

const router = express.Router();

router.get('/', requireAuth, requireAdmin, listArtisans);

module.exports = router;
