const express = require('express');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { listArtisans, getArtisanById, approveArtisan } = require('../controllers/admin.controller');

const router = express.Router();

router.get('/', requireAuth, requireAdmin, listArtisans);
router.get('/:id', requireAuth, requireAdmin, getArtisanById);
router.patch('/:id/approve', requireAuth, requireAdmin, approveArtisan);

module.exports = router;
