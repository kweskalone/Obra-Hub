const express = require('express');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { listCraftCategories, createCategory } = require('../controllers/craftCategory.controller');

const router = express.Router();

router.get('/', listCraftCategories);
router.post('/', requireAuth, requireAdmin, createCategory);

module.exports = router;
