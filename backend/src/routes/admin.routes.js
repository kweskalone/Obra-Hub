const express = require('express');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const {
  listArtisans,
  getArtisanById,
  approveArtisan,
  rejectArtisan,
} = require('../controllers/admin.controller');

const router = express.Router();

router.get('/', requireAuth, requireAdmin, listArtisans);
router.get('/:id', requireAuth, requireAdmin, getArtisanById);
router.patch('/:id/approve', requireAuth, requireAdmin, approveArtisan);
router.patch('/:id/reject', requireAuth, requireAdmin, rejectArtisan);

module.exports = router;
