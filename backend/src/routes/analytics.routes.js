const express = require('express');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { getAnalytics } = require('../controllers/analytics.controller');

const router = express.Router();

router.get('/', requireAuth, requireAdmin, getAnalytics);

module.exports = router;
